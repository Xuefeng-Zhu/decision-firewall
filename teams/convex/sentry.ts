import { actionGeneric, queryGeneric } from "convex/server";
import { ConvexError, v } from "convex/values";
import { teamApi } from "../api";
import {
  readTeamSentryEvent,
  sentryEnabled,
  ReadError,
  type SentryEvidence,
} from "../../server/sentry-read";

const teamId = v.id("teams");

export const status = queryGeneric({
  args: { teamId },
  returns: v.object({ enabled: v.boolean() }),
  handler: async (ctx, args): Promise<{ enabled: boolean }> => {
    const team = await ctx.runQuery(teamApi.detail, args);
    return { enabled: sentryEnabled(team, process.env) };
  },
});

export const read = actionGeneric({
  args: { teamId, eventId: v.string() },
  handler: async (ctx, { teamId, eventId }): Promise<SentryEvidence> => {
    try {
      return await readTeamSentryEvent(
        () => ctx.runQuery(teamApi.detail, { teamId }),
        process.env,
        eventId,
      );
    } catch (error) {
      if (error instanceof ReadError) throw new ConvexError(error.message);
      throw error;
    }
  },
});
