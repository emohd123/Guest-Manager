import { redirect } from "next/navigation";

/** Old address for the reset page. The working page lives at /account/forgot-password. */
export default function ForgotPasswordRedirect() {
  redirect("/account/forgot-password");
}
