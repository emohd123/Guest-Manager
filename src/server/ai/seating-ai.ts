import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { AiLayoutSchema, aiToCustom } from "@/lib/seating-ai";
import type { CustomBuilderInput } from "@/lib/seating-builder";

const MODEL = "claude-opus-5-5";

const SYSTEM = `You turn a venue floor plan into a seating layout for an event ticketing website.
The input is a photo, a scanned or drawn floor plan, a quick hand sketch, and/or written notes from the event organizer. It may be in English or Arabic.

Lay everything out on a 16:9 board. Give the centre of each thing as x (0 = left edge, 100 = right edge) and y (0 = top edge, 100 = bottom edge). Keep the same arrangement and proportions as the plan: if the plan is rotated or in perspective, straighten it so it reads as seen from above. Leave a small margin at the edges.

Things you can place:
- tables: each table with its number and seat count. Shapes: round, square, booth (sofa), long (rectangle lying left-right), tall (rectangle standing up-down). Use the numbers written on the plan; otherwise number them 1, 2, 3... left to right, front to back. If seats are not drawn, use the count in the notes, else 8 for round, 4 for square, 6 for long or tall tables, 6 for booths.
- seat_blocks: rows of individual seats (theatre, cinema, conference, stands). One block per section. rows and seats_per_row are counts; first_row is the row nearest the stage (usually A). width is how wide the block is in percent of the board width. Use curve (0 to 40) for rows that bend round the stage, rotation for blocks that are angled.
- labels: stage, bar, entrance, wall, area (a coloured zone such as a dance floor or VIP lounge), text (any other note). width and height are percent of the board.

Price groups: make one group per kind of ticket the plan or notes mention (VIP, Regular, Gold...). Tables usually sell as whole_table; seat blocks sell as single_seat. Put a price only if one is written; else null. Every table and seat block must name one of your groups.

Rules: never invent extra rooms or furniture that is not shown or described. Count carefully. At most 120 tables, 3000 seats in total. In summary, say in plain words what you built and anything you guessed.`;

export class SeatingAiUnavailable extends Error {}

/** Reads a floor-plan picture and/or notes and returns a designer layout. */
export async function layoutFromPicture(input: {
  image?: { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif" };
  notes?: string;
}): Promise<{ layout: CustomBuilderInput; summary: string; error: string | null }> {
  if (!process.env.ANTHROPIC_API_KEY) throw new SeatingAiUnavailable("The AI layout helper is not switched on yet.");
  const client = new Anthropic();
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (input.image) {
    content.push({ type: "image", source: { type: "base64", media_type: input.image.mediaType, data: input.image.data } });
  }
  content.push({
    type: "text",
    text: input.notes?.trim()
      ? `Organizer notes (follow them where they add to or correct the picture):\n${input.notes.trim()}`
      : "Build the seating layout from this plan.",
  });
  // If the model declines (a rare false alarm on a photo), the API retries
  // the same request on the fallback model inside this one call.
  const response = await client.beta.messages.parse({
    model: MODEL,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: [{ model: "claude-opus-4-8" }],
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    output_config: { effort: "medium", format: betaZodOutputFormat(AiLayoutSchema) },
    system: SYSTEM,
    messages: [{ role: "user", content }],
  });
  if (response.stop_reason === "refusal") throw new Error("The AI could not read this picture. Try another photo or add notes.");
  if (response.stop_reason === "max_tokens" || !response.parsed_output) {
    throw new Error("The plan was too big to read in one go. Try a smaller part of the room.");
  }
  const { layout, error } = aiToCustom(response.parsed_output);
  return { layout, summary: response.parsed_output.summary, error };
}
