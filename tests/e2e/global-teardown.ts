import { stopMockSupabase } from "./mock-supabase";

export default async function globalTeardown(): Promise<void> {
  await stopMockSupabase();
}
