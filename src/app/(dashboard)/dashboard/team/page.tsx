"use client";

import { useState } from "react";
import { UserPlus } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export default function TeamPage() {
  const utils = trpc.useUtils();
  const { data: access } = trpc.settings.getAccess.useQuery();
  const { data: team, isLoading, error } = trpc.settings.getMyTeam.useQuery(undefined, { enabled: access?.canManageTeam === true });
  const [email, setEmail] = useState("");
  const [removing, setRemoving] = useState<{ id: string; label: string } | null>(null);
  const add = trpc.settings.addTeamMember.useMutation({
    onSuccess: () => {
      toast.success("Added to your team");
      setEmail("");
      utils.settings.getMyTeam.invalidate();
    },
  });
  const remove = trpc.settings.removeTeamMember.useMutation({
    onSuccess: () => {
      toast.success("Removed from your team");
      utils.settings.getMyTeam.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  if (access && !access.canManageTeam) {
    return <p className="theme-panel p-8 text-sm text-muted-foreground">Only the organizer can manage the team.</p>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-20">
      <div>
        <h1 className="text-3xl font-black tracking-tight text-foreground">Team</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Add people who help run your events, such as a hostess. They see and do the same as you for all your events, on the website and in the app. Only you can add or remove people.
        </p>
      </div>

      <form
        className="theme-panel space-y-4 p-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (email.trim()) add.mutate({ email: email.trim() });
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="team-email">Their iTicket email</Label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input
              id="team-email"
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(event) => { setEmail(event.target.value); add.reset(); }}
              placeholder="name@example.com"
              className="h-12 sm:flex-1"
            />
            <Button type="submit" disabled={add.isPending} className="h-12 gap-2 px-6 font-bold">
              <UserPlus className="h-4 w-4" />
              {add.isPending ? "Adding..." : "Add to team"}
            </Button>
          </div>
        </div>
        {add.error ? <p role="alert" className="text-sm font-semibold text-destructive">{add.error.message.startsWith("[") ? "Enter a valid email address." : add.error.message}</p> : null}
        <p className="text-xs text-muted-foreground">They need their own iTicket account first. Once added, they sign in as usual and your events appear.</p>
      </form>

      <div className="theme-panel divide-y divide-border">
        {error ? <p className="p-6 text-sm text-destructive">{error.message}</p> : null}
        {isLoading || !access ? <div className="p-6"><Skeleton className="h-12 w-full" /></div> : null}
        {team?.map((person) => (
          <div key={person.id} className="flex items-center justify-between gap-4 p-5">
            <div className="min-w-0">
              <p className="truncate font-bold text-foreground">{person.name || person.email}</p>
              <p className="truncate text-sm text-muted-foreground">{person.email}</p>
            </div>
            {person.main ? (
              <span className="shrink-0 rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">Organizer</span>
            ) : (
              <Button variant="outline" className="shrink-0" disabled={remove.isPending} onClick={() => setRemoving({ id: person.id, label: person.name || person.email })}>Remove</Button>
            )}
          </div>
        ))}
        {team && !team.some((person) => !person.main) ? <p className="p-5 text-sm text-muted-foreground">You have not added anyone yet.</p> : null}
      </div>

      <AlertDialog open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.label}?</AlertDialogTitle>
            <AlertDialogDescription>
              They lose access to your events straight away. Their own iTicket account and tickets stay. If they know the scanner code of an event, change it on the event&apos;s Devices page.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (removing) remove.mutate({ userId: removing.id }); }}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
