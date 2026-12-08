"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { trpc } from "@/lib/trpc/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowLeft, ArrowRight, CalendarDays, Activity, Zap, ShieldCheck, Plus, Building2 } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { TIMEZONE_OPTIONS } from "@/lib/timezones";
import { bilingualEventDetailsSchema } from "@/lib/event-details";
import { BilingualEventFields } from "@/components/dashboard/bilingual-event-fields";
import { eventCategories } from "@/lib/marketplace";

const eventSchema = bilingualEventDetailsSchema.extend({
  eventType: z.enum(["single", "recurring", "multi_day", "session", "conference"]),
  startsAt: z.string().min(1, "Start date is required"),
  endsAt: z.string().optional(),
  timezone: z.string().optional(),
  maxCapacity: z.number().int().positive().optional(),
  registrationEnabled: z.boolean().optional().default(false),
  customerCompanyId: z.string().uuid().nullable().optional(),
  categorySlug: z.string().optional(),
});

type EventFormData = z.input<typeof eventSchema>;

const steps = [
  { title: "Details", description: "Event information" },
  { title: "Schedule", description: "Date and time" },
  { title: "Settings", description: "Capacity and registration" },
];

export default function NewEventPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [isPrivateConference, setIsPrivateConference] = useState(false);
  const [showCustomerForm, setShowCustomerForm] = useState(false);
  const [customerDraft, setCustomerDraft] = useState({
    legalName: "", displayName: "", email: "", mobile: "", vatNumber: "", website: "", country: "", address: "", notes: "",
  });
  const customerCompanies = trpc.customerCompanies.list.useQuery(undefined, { enabled: step === 2 });
  const createCustomerCompany = trpc.customerCompanies.create.useMutation({
    onSuccess: (customer) => {
      setValue("customerCompanyId", customer.id);
      setShowCustomerForm(false);
      setCustomerDraft({ legalName: "", displayName: "", email: "", mobile: "", vatNumber: "", website: "", country: "", address: "", notes: "" });
      void customerCompanies.refetch();
      toast.success("Customer company added and linked");
    },
    onError: (err) => toast.error(err.message),
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
    watch,
    setValue,
    trigger,
  } = useForm<EventFormData>({
    resolver: zodResolver(eventSchema),
    defaultValues: {
      title: "", titleAr: "", shortDescription: "", shortDescriptionAr: "", description: "", descriptionAr: "",
      eventType: "single",
      registrationEnabled: false,
    },
  });

  useEffect(() => {
    const privateMode = new URLSearchParams(window.location.search).get("private") === "1";
    setIsPrivateConference(privateMode);
    if (privateMode) setValue("eventType", "conference");
  }, [setValue]);

  const createEvent = trpc.events.create.useMutation({
    onSuccess: (event) => {
      toast.success("Event created");
      router.push(isPrivateConference ? `/dashboard/private-events/${event.id}` : `/dashboard/events/${event.id}`);
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const onSubmit = (data: EventFormData) => {
    createEvent.mutate({
      title: data.title,
      titleAr: data.titleAr,
      shortDescriptionAr: data.shortDescriptionAr,
      descriptionAr: data.descriptionAr,
      description: data.description,
      shortDescription: data.shortDescription,
      eventType: data.eventType,
      startsAt: new Date(data.startsAt).toISOString(),
      endsAt: data.endsAt ? new Date(data.endsAt).toISOString() : undefined,
      timezone: data.timezone,
      maxCapacity: typeof data.maxCapacity === "number" ? data.maxCapacity : undefined,
      registrationEnabled: data.registrationEnabled,
      customerCompanyId: data.customerCompanyId ?? undefined,
      categorySlug: !isPrivateConference && data.categorySlug ? data.categorySlug : undefined,
    });
  };

  const nextStep = async () => {
    let fieldsToValidate: (keyof EventFormData)[] = [];
    if (step === 0) fieldsToValidate = ["title", "titleAr", "shortDescription", "shortDescriptionAr", "description", "descriptionAr"];
    else if (step === 1) fieldsToValidate = ["eventType", "startsAt", "endsAt", "timezone"];
    
    const isValid = await trigger(fieldsToValidate);
    if (isValid) {
      setStep((s) => Math.min(s + 1, steps.length - 1));
    }
  };
  const prevStep = () => setStep((s) => Math.max(s - 1, 0));

  const inputClasses = "theme-input h-14 rounded-2xl text-sm font-semibold tracking-[0.04em] shadow-sm";
  const labelClasses = "theme-label mb-3 block";

  return (
    <div className="mx-auto max-w-4xl pb-20 px-2 space-y-12">
      <div className="flex items-center gap-6">
        <Link href={isPrivateConference ? "/dashboard/private-events" : "/dashboard/events"}>
          <Button variant="ghost" size="icon" className="theme-ghost-surface h-14 w-14 rounded-2xl border transition-all group">
            <ArrowLeft className="h-6 w-6 group-hover:-translate-x-1 transition-transform" />
          </Button>
        </Link>
        <motion.div initial={{ x: -20, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
          <h1 className="text-4xl font-black text-foreground dark:text-white tracking-tighter leading-none">{isPrivateConference ? "Create Private Conference" : "Create Event"}</h1>
          <p className="text-muted-foreground dark:text-white/40 font-bold uppercase tracking-[0.2em] text-[10px] mt-2 flex items-center gap-2">
             <Activity className="h-3 w-3 text-primary animate-pulse" />
             {isPrivateConference ? "Add private access, schedule, speakers, and attendees" : "Add the basics, schedule, and registration settings"}
          </p>
        </motion.div>
      </div>

      {/* Step indicator */}
      <div className="flex gap-4">
        {steps.map((s, i) => (
          <button
            key={i}
            onClick={() => i < step && setStep(i)}
            className={cn(
               "flex-1 group transition-all",
               i <= step ? "cursor-pointer" : "cursor-not-allowed opacity-30"
            )}
          >
            <div className={cn(
               "h-1.5 rounded-full transition-all duration-500",
               i < step ? "bg-green-500" : i === step ? "bg-primary" : "bg-border"
            )} />
            <div className="mt-4 text-left">
               <p className={cn(
                  "text-[8px] font-black uppercase tracking-[0.4em] transition-colors",
                  i === step ? "text-primary" : "text-muted-foreground dark:text-white/20"
               )}>PHASE_0{i + 1}</p>
               <p className={cn(
                  "text-[10px] font-black uppercase tracking-tighter transition-colors",
                  i === step ? "text-foreground dark:text-white" : "text-muted-foreground/70 dark:text-white/10"
               )}>{s.title}</p>
            </div>
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit(onSubmit, (invalid) => {
        if (["title", "titleAr", "shortDescription", "shortDescriptionAr", "description", "descriptionAr"].some((field) => field in invalid)) setStep(0);
        else if (invalid.startsAt || invalid.endsAt || invalid.eventType) setStep(1);
        toast.error("Please complete all required fields in English and Arabic and check the event schedule.");
      })} className="relative">
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="theme-panel space-y-8 p-10 md:p-12 backdrop-blur-xl"
          >
             <div className="mb-10">
                <p className="text-[10px] font-black text-primary uppercase tracking-[0.4em] mb-2">{steps[step].description}</p>
                <h2 className="text-2xl font-black text-foreground dark:text-white uppercase tracking-tighter leading-none">{steps[step].title}</h2>
             </div>

            {/* Step 1: Details */}
            {step === 0 && (
              <div className="space-y-8">
                <BilingualEventFields idPrefix="new-event" registerField={(key) => register(key)} errors={{
                  title: errors.title?.message, titleAr: errors.titleAr?.message,
                  shortDescription: errors.shortDescription?.message, shortDescriptionAr: errors.shortDescriptionAr?.message,
                  description: errors.description?.message, descriptionAr: errors.descriptionAr?.message,
                }} />
                {!isPrivateConference && <div className="space-y-2">
                  <Label htmlFor="new-event-category">Event category</Label>
                  <Select value={watch("categorySlug") || "none"} onValueChange={(value) => setValue("categorySlug", value === "none" ? "" : value)}>
                    <SelectTrigger id="new-event-category"><SelectValue placeholder="Choose an event category" /></SelectTrigger>
                    <SelectContent><SelectItem value="none">Uncategorized</SelectItem>{eventCategories.filter((category) => category.kind !== "service").map((category) => <SelectItem key={category.slug} value={category.slug}>{category.label}</SelectItem>)}</SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">Published events appear in this category on the website and app home page. You can change it later in event settings.</p>
                </div>}
                <div className="flex justify-end pt-4">
                  <Button type="button" onClick={nextStep} className="h-14 px-10 rounded-2xl bg-primary text-white font-black uppercase tracking-widest transition-all hover:scale-105 active:scale-95 flex gap-3 shadow-2xl shadow-primary/20">
                    Continue <ArrowRight className="h-5 w-5" />
                  </Button>
                </div>
              </div>
            )}

            {/* Step 2: Schedule */}
            {step === 1 && (
              <div className="space-y-8">
                <div className="space-y-2">
                  <Label className={labelClasses}>Event Type</Label>
                  {isPrivateConference ? <div className="flex h-14 items-center rounded-2xl border border-cyan-500/30 bg-cyan-500/10 px-4 text-sm font-black text-cyan-700 dark:text-cyan-200">Private conference</div> : <Select
                    value={watch("eventType")}
                    onValueChange={(v) => setValue("eventType", v as EventFormData["eventType"])}
                  >
                    <SelectTrigger className={inputClasses}>
                      <SelectValue placeholder="Select event type" />
                    </SelectTrigger>
                    <SelectContent className="rounded-2xl overflow-hidden">
                      <SelectItem value="single" className="font-black uppercase text-[10px] tracking-widest py-3">Single event</SelectItem>
                      <SelectItem value="recurring" className="font-black uppercase text-[10px] tracking-widest py-3">Recurring event</SelectItem>
                      <SelectItem value="multi_day" className="font-black uppercase text-[10px] tracking-widest py-3">Multi-day event</SelectItem>
                      <SelectItem value="session" className="font-black uppercase text-[10px] tracking-widest py-3">Session</SelectItem>
                    </SelectContent>
                  </Select>}
                </div>
                <div className="grid gap-8 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label className={labelClasses}>Start Date & Time *</Label>
                    <Input
                      className={inputClasses}
                      type="datetime-local"
                      {...register("startsAt")}
                    />
                    {errors.startsAt && (
                      <p className="text-[10px] font-bold text-red-500 uppercase tracking-widest mt-2">
                        {errors.startsAt.message}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label className={labelClasses}>End Date & Time</Label>
                    <Input
                      className={inputClasses}
                      type="datetime-local"
                      {...register("endsAt")}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label className={labelClasses}>Timezone</Label>
                  <Select
                    value={watch("timezone") || "America/Los_Angeles"}
                    onValueChange={(v) => setValue("timezone", v)}
                  >
                    <SelectTrigger className={inputClasses}>
                      <SelectValue placeholder="Select timezone" />
                    </SelectTrigger>
                    <SelectContent className="rounded-2xl">
                      {TIMEZONE_OPTIONS.map((timezoneOption) => (
                        <SelectItem
                          key={timezoneOption.value}
                          value={timezoneOption.value}
                          className="py-3 text-xs font-semibold tracking-normal"
                        >
                          {timezoneOption.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex justify-between pt-4">
                  <Button type="button" variant="outline" onClick={prevStep} className="theme-ghost-surface h-14 px-8 rounded-2xl font-black uppercase tracking-widest text-[10px] flex gap-3">
                    <ArrowLeft className="h-5 w-5" /> Back
                  </Button>
                  <Button type="button" onClick={nextStep} className="h-14 px-10 rounded-2xl bg-primary text-white font-black uppercase tracking-widest transition-all hover:scale-105 active:scale-95 flex gap-3 shadow-2xl shadow-primary/20">
                    Continue <ArrowRight className="h-5 w-5" />
                  </Button>
                </div>
              </div>
            )}

            {/* Step 3: Settings */}
            {step === 2 && (
              <div className="space-y-8">
                <div className="theme-panel-subtle space-y-5 p-8">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div className="rounded-2xl bg-primary/10 p-3 text-primary"><Building2 className="h-5 w-5" /></div>
                      <div>
                        <Label className={labelClasses}>Related customer / company</Label>
                        <p className="text-xs text-muted-foreground">Assign this event to a customer so their approved account can access only this event.</p>
                      </div>
                    </div>
                    <Button type="button" variant="outline" onClick={() => setShowCustomerForm((value) => !value)} className="theme-ghost-surface shrink-0 rounded-xl font-bold">
                      <Plus className="mr-2 h-4 w-4" /> Add customer
                    </Button>
                  </div>
                  <select
                    value={watch("customerCompanyId") ?? ""}
                    onChange={(event) => setValue("customerCompanyId", event.target.value || null)}
                    className={cn(inputClasses, "w-full bg-background px-4")}
                  >
                    <option value="">No customer linked</option>
                    {(customerCompanies.data ?? []).map((customer) => (
                      <option key={customer.id} value={customer.id}>{customer.displayName || customer.legalName} — {customer.email}</option>
                    ))}
                  </select>
                  {showCustomerForm && (
                    <div className="space-y-4 rounded-2xl border border-border bg-background/70 p-5">
                      <div className="grid gap-4 sm:grid-cols-2">
                        {([
                          ["legalName", "Legal name *"], ["displayName", "Display name"], ["email", "Company email *"], ["mobile", "Mobile"],
                          ["vatNumber", "VAT number"], ["website", "Website"], ["country", "Country"], ["address", "Address"],
                        ] as const).map(([key, label]) => (
                          <div key={key} className="space-y-2">
                            <Label>{label}</Label>
                            <Input value={customerDraft[key]} onChange={(event) => setCustomerDraft((draft) => ({ ...draft, [key]: event.target.value }))} placeholder={label.replace(" *", "")} />
                          </div>
                        ))}
                      </div>
                      <div className="space-y-2"><Label>Notes</Label><Textarea value={customerDraft.notes} onChange={(event) => setCustomerDraft((draft) => ({ ...draft, notes: event.target.value }))} /></div>
                      <div className="flex justify-end gap-3">
                        <Button type="button" variant="ghost" onClick={() => setShowCustomerForm(false)}>Cancel</Button>
                        <Button type="button" disabled={createCustomerCompany.isPending || !customerDraft.legalName || !customerDraft.email} onClick={() => createCustomerCompany.mutate({
                          legalName: customerDraft.legalName, displayName: customerDraft.displayName || null, email: customerDraft.email,
                          mobile: customerDraft.mobile || null, vatNumber: customerDraft.vatNumber || null, website: customerDraft.website || null,
                          country: customerDraft.country || null, address: customerDraft.address ? { line1: customerDraft.address } : null, notes: customerDraft.notes || null,
                        })}>{createCustomerCompany.isPending ? "Saving..." : "Save customer"}</Button>
                      </div>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <Label className={labelClasses}>Maximum Capacity</Label>
                  <Input
                    className={inputClasses}
                    type="number"
                    placeholder="Leave blank for unlimited capacity"
                    {...register("maxCapacity", { 
                      setValueAs: (v) => v === "" || Number.isNaN(parseInt(v, 10)) ? undefined : parseInt(v, 10) 
                    })}
                  />
                  {errors.maxCapacity && (
                    <p className="text-[10px] font-bold text-red-500 uppercase tracking-widest mt-2">{errors.maxCapacity.message}</p>
                  )}
                </div>
                <div className="theme-panel-subtle flex items-start gap-6 p-8 group hover:bg-muted/60 dark:hover:bg-white/5 transition-all">
                   <div className="pt-1">
                      <Checkbox
                        id="registrationEnabled"
                        checked={watch("registrationEnabled")}
                        onCheckedChange={(checked) =>
                          setValue("registrationEnabled", !!checked)
                        }
                        className="h-6 w-6 rounded-lg border-2 border-border dark:border-white/20 data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                      />
                   </div>
                  <div className="space-y-1">
                    <Label htmlFor="registrationEnabled" className="text-sm font-black text-foreground dark:text-white italic uppercase tracking-tight leading-none">
                      Enable Registration
                    </Label>
                    <p className="text-[9px] font-bold text-muted-foreground dark:text-white/20 uppercase tracking-[0.2em] leading-relaxed">
                      Allow attendees to register or purchase access for this event.
                    </p>
                  </div>
                </div>
                <div className="flex justify-between pt-8">
                  <Button type="button" variant="outline" onClick={prevStep} className="theme-ghost-surface h-14 px-8 rounded-2xl font-black uppercase tracking-widest text-[10px] flex gap-3">
                    <ArrowLeft className="h-5 w-5" /> Back
                  </Button>
                  <Button
                    type="submit"
                    disabled={createEvent.isPending}
                    className="h-14 px-12 rounded-2xl bg-primary text-white font-black uppercase tracking-widest transition-all hover:scale-105 active:scale-95 flex gap-3 shadow-2xl shadow-primary/20 disabled:opacity-20"
                  >
                    {createEvent.isPending ? "Creating..." : "Create Event"}
                    {!createEvent.isPending && <ShieldCheck className="h-5 w-5" />}
                  </Button>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </form>
    </div>
  );
}
