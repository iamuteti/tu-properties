"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingState } from "@/components/ui/entity-states";
import { authApi } from "@/lib/api";

/** `useSearchParams` needs a Suspense boundary or the build cannot prerender. */
export default function ResetPasswordPage() {
    return (
        <Suspense fallback={<LoadingState label="Loading…" />}>
            <ResetPasswordForm />
        </Suspense>
    );
}

function ResetPasswordForm() {
    const token = useSearchParams().get("token");
    const [password, setPassword] = useState("");
    const [confirmation, setConfirmation] = useState("");
    const [done, setDone] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const onSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!token) return;
        if (password !== confirmation) {
            setError("The two passwords do not match.");
            return;
        }
        setError(null);
        setBusy(true);
        try {
            await authApi.resetPassword(token, password);
            setDone(true);
        } catch (err: any) {
            setError(err.response?.data?.message || "Could not reset the password. Please try again.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="space-y-6">
            <div className="space-y-2 text-center">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">
                    {done ? "Password changed" : "Choose a new password"}
                </h1>
                <p className="text-sm text-muted-foreground">
                    {done
                        ? "You have been signed out everywhere. Sign in with your new password."
                        : token
                            ? "Use at least 8 characters."
                            : "This link is missing its token. Request a new one."}
                </p>
            </div>

            {!done && token && (
                <form onSubmit={onSubmit} className="space-y-4">
                    <div className="space-y-2">
                        <label htmlFor="password" className="text-sm font-medium leading-none">
                            New password
                        </label>
                        <Input
                            id="password"
                            type="password"
                            autoComplete="new-password"
                            required
                            minLength={8}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            disabled={busy}
                        />
                    </div>
                    <div className="space-y-2">
                        <label htmlFor="confirmation" className="text-sm font-medium leading-none">
                            Repeat new password
                        </label>
                        <Input
                            id="confirmation"
                            type="password"
                            autoComplete="new-password"
                            required
                            minLength={8}
                            value={confirmation}
                            onChange={(e) => setConfirmation(e.target.value)}
                            disabled={busy}
                        />
                    </div>
                    {error && (
                        <div className="rounded-md bg-destructive/15 p-3 text-sm text-destructive">{error}</div>
                    )}
                    <Button type="submit" className="w-full" disabled={busy}>
                        {busy ? "Saving..." : "Set new password"}
                    </Button>
                </form>
            )}

            <div className="flex justify-center gap-4 text-sm">
                <Link href="/auth/login" className="font-medium text-primary hover:underline">
                    Back to sign in
                </Link>
                {!done && (
                    <Link href="/auth/forgot-password" className="font-medium text-primary hover:underline">
                        Request a new link
                    </Link>
                )}
            </div>
        </div>
    );
}
