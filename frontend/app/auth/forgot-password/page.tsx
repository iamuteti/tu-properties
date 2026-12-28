"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authApi } from "@/lib/api";

export default function ForgotPasswordPage() {
    const [email, setEmail] = useState("");
    const [sent, setSent] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const onSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setBusy(true);
        try {
            await authApi.forgotPassword(email.trim());
            setSent(true);
        } catch (err: any) {
            setError(err.response?.data?.message || "Could not send the request. Please try again.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-6">
            <div className="space-y-2 text-center">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">
                    {sent ? "Check your email" : "Reset your password"}
                </h1>
                <p className="text-sm text-muted-foreground">
                    {sent
                        ? `If ${email.trim()} has an account, a reset link is on its way. It expires in 30 minutes.`
                        : "Enter your email and we will send you a link to choose a new password."}
                </p>
            </div>

            {!sent && (
                <form onSubmit={onSubmit} className="space-y-4">
                    <div className="space-y-2">
                        <label htmlFor="email" className="text-sm font-medium leading-none">
                            Email
                        </label>
                        <Input
                            id="email"
                            type="email"
                            required
                            placeholder="name@example.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            disabled={busy}
                        />
                    </div>
                    {error && (
                        <div className="rounded-md bg-destructive/15 p-3 text-sm text-destructive">{error}</div>
                    )}
                    <Button type="submit" className="w-full" disabled={busy}>
                        {busy ? "Sending..." : "Send reset link"}
                    </Button>
                </form>
            )}

            <div className="text-center text-sm">
                <Link href="/auth/login" className="font-medium text-primary hover:underline">
                    Back to sign in
                </Link>
            </div>
        </div>
    );
}
