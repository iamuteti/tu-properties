import { redirect } from "next/navigation";

// Self-registration was removed. New organizations start from the trial signup on
// the landing page; colleagues are invited by their administrator.
export default function RegisterPage() {
    redirect("/");
}
