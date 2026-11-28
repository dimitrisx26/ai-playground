import { Component, computed, signal, WritableSignal } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import {
  form,
  FormField,
  FormRoot,
  max,
  maxLength,
  min,
  minLength,
  required,
} from '@angular/forms/signals';

interface StreamRequest {
  prompt: string;
  system_prompt: string;
  model: Model;
  temperature: number;
  max_tokens: number;
}

type UsageData = {
  input: number;
  output: number;
  thinking: number;
};

type StreamStatus = 'idle' | 'streaming' | 'error' | 'done';

type Model = 'gpt-4o-mini' | 'gpt-4o';

const MODEL_PRICING = {
  'gpt-4o-mini': {
    input: 0.15,
    output: 0.6,
  },
  'gpt-4o': {
    input: 2.5,
    output: 10.0,
  },
};

@Component({
  imports: [CurrencyPipe, FormField, FormRoot],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('ai-playground');

  private abortController: AbortController | null = null;

  private url = 'http://localhost:8000/api/stream';

  private activeModel: WritableSignal<Model> = signal('gpt-4o-mini');

  formModel = signal<StreamRequest>({
    prompt: '',
    system_prompt: '',
    model: 'gpt-4o-mini',
    temperature: 0.2,
    max_tokens: 160,
  });

  form = form(
    this.formModel,
    (schema) => {
      required(schema.prompt, { message: 'Prompt is required' });
      minLength(schema.prompt, 3, { message: 'Prompt must be at least 3 characters' });
      maxLength(schema.prompt, 500, { message: 'Prompt must be at most 500 characters' });
      min(schema.temperature, 0.0, { message: 'Temperature must be at least 0.0' });
      max(schema.temperature, 2.0, { message: 'Temperature must be at most 2.0' });
      min(schema.max_tokens, 10, { message: 'Max tokens must be at least 10' });
      max(schema.max_tokens, 1000, { message: 'Max tokens must be at most 1000' });
    },
    {
      submission: {
        action: async () => {
          await this.startStream();
        },
      },
    },
  );

  output: WritableSignal<string> = signal('');
  error: WritableSignal<string | null> = signal(null);
  usage: WritableSignal<UsageData | null> = signal(null);
  status: WritableSignal<StreamStatus> = signal('idle');

  readonly cost = computed(() => {
    const usage = this.usage();
    if (!usage) return null;

    return (
      (usage.input * MODEL_PRICING[this.activeModel()].input +
        usage.output * MODEL_PRICING[this.activeModel()].output) /
      1_000_000
    );
  });

  async startStream() {
    this.abortController?.abort();
    this.abortController = new AbortController();

    this.activeModel.set(this.formModel().model);

    this.output.set('');
    this.error.set(null);
    this.usage.set(null);
    this.status.set('streaming');

    const payload = this.formModel();

    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: this.abortController.signal,
      });

      if (!response.ok || !response.body) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          buffer += decoder.decode();
          break;
        }

        buffer += decoder.decode(value, { stream: true });

        // Split complete SSE frames; keep incomplete tail in `buffer`
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          this.handleSseFrame(frame);
        }
      }

      // Parse any remaining complete frame left after stream closed
      if (buffer.trim()) {
        this.handleSseFrame(buffer);
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        this.status.set('idle');
        return;
      }

      this.error.set(err instanceof Error ? err.message : 'Stream failed');
      this.status.set('error');
    } finally {
      this.abortController = null;
    }
  }

  stopStream() {
    this.abortController?.abort();
  }

  private handleSseFrame(frame: string) {
    let eventType = 'message';
    const dataLines: string[] = [];

    for (const line of frame.split(/\r?\n/)) {
      if (line.startsWith('event:')) {
        eventType = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length === 0) return;

    const data = JSON.parse(dataLines.join('\n'));

    switch (eventType) {
      case 'delta':
        this.output.update((prev) => prev + data.text);
        break;
      case 'usage':
        this.usage.set(data);
        break;
      case 'error':
        this.error.set(data.message);
        this.status.set('error');
        break;
      case 'done':
        this.status.set('done');
        break;
    }
  }
}
