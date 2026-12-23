import { TRPCProvider } from "@/providers/trpc-provider";

export const metadata = {
  title: "Check-in App",
  description: "Check in your guests quickly and securely.",
};

export default function CheckinLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <TRPCProvider>
      <main className="flex h-screen w-full flex-col overflow-hidden bg-zinc-50 dark:bg-zinc-950">
        {children}
      </main>
    </TRPCProvider>
  );
}
