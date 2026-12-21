// Placeholder until the dashboard (design/screens/03-dashboard.html) is built.
export default function Home() {
  return (
    <main className="flex min-h-dvh flex-col items-start gap-4 p-8">
      <span className="inline-flex h-6 items-center rounded-sm bg-signal px-2 text-label font-bold text-on-signal">
        AI
      </span>
      <h1 className="text-h1">HumanAI</h1>
      <p className="text-body text-muted">
        אנשים וסוכני AI עובדים על אותו לוח.
      </p>
      <p className="font-mono text-mono text-muted">$0.00</p>
    </main>
  );
}
