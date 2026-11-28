import json
import os
from typing import Annotated

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from openai import AsyncOpenAI
from pydantic import BaseModel, Field

load_dotenv()

app = FastAPI()
client = AsyncOpenAI(api_key=os.environ.get("OPENAI_API_KEY"))

origins = [
    "http://localhost",
    "http://localhost:4200",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class Completion(BaseModel):
    prompt: Annotated[str, Field(min_length=3, max_length=500)] = "Hello, how are you?"
    system_prompt: str = "You are a helpful assistant."
    model: str = "gpt-4o-mini"
    temperature: Annotated[float, Field(ge=0.0, le=2.0)] = 0.2
    max_tokens: Annotated[int, Field(ge=10, le=1000)] = 160


@app.get("/")
def read_root():
    return {"Hello": "World"}


def format_sse(event: str, data: dict):
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


async def get_streaming_response(body: Completion):
    response = None
    try:
        response = await client.chat.completions.create(
            model=body.model,
            messages=[
                {"role": "system", "content": body.system_prompt},
                {"role": "user", "content": body.prompt},
            ],
            max_completion_tokens=body.max_tokens,
            temperature=body.temperature,
            stream=True,
            stream_options={"include_usage": True},
            timeout=30.0,
        )

        async for data in response:
            if data.choices and (content := data.choices[0].delta.content):
                yield format_sse("delta", {"text": content})

            if data.usage:
                details = getattr(data.usage, "completion_tokens_details", None)
                thinking = getattr(details, "reasoning_tokens", None) or 0
                yield format_sse(
                    "usage",
                    {
                        "input": data.usage.prompt_tokens,
                        "output": data.usage.completion_tokens,
                        "thinking": thinking,
                    },
                )

        yield format_sse("done", {})

    except Exception as exc:  # noqa: BLE001
        yield format_sse("error", {"message": str(exc)})

    finally:
        if response is not None:
            await response.close()


@app.post("/api/stream")
def stream_response(body: Completion):
    return StreamingResponse(
        media_type="text/event-stream",
        content=get_streaming_response(body),
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
