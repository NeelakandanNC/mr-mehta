import { withRecording } from "@/server/recording";
import { transcribe } from "@/server/sarvam/transcribe";

export const maxDuration = 60;

export const POST = (request: Request) => withRecording(request, transcribe);
