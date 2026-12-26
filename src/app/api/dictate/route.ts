import { withRecording } from "@/server/recording";
import { dictate } from "@/server/sarvam/dictate";

export const maxDuration = 60;

export const POST = (request: Request) => withRecording(request, dictate);
