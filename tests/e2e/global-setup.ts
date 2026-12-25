import { startMockSupabase } from "./mock-supabase";

/** Starts the in-memory mock Supabase server used by every E2E test. */
export default async function globalSetup(): Promise<void> {
  try {
    await startMockSupabase();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EADDRINUSE") {
      console.warn("[mock-supabase] port already in use — reusing the already-running mock server");
      return;
    }
    throw err;
  }
}
