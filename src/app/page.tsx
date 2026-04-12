import { DumpsterApp } from "@/components/dumpster-app";

export default function HomePage() {
  return (
    <DumpsterApp
      supabaseUrl={process.env.NEXT_PUBLIC_SUPABASE_URL}
      supabaseAnonKey={process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY}
    />
  );
}
