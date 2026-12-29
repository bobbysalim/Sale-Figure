"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const { data, error: loginError } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (loginError) throw loginError;

      const { data: profile, error: profileError } = await supabase
        .from("user_profiles")
        .select("full_name, role, is_active")
        .eq("id", data.user.id)
        .single();

      if (profileError) throw profileError;

      if (!profile?.is_active) {
        await supabase.auth.signOut();
        throw new Error("Your account is inactive.");
      }

      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-950 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <img
            src="/hotel-vaibhav-logo.png"
            alt="Hotel Vaibhav Bhagalpur"
            className="mx-auto h-28 w-28 rounded-full object-contain shadow-lg"
          />
          <h1 className="mt-5 text-3xl font-bold tracking-wider text-white">
            HOTEL VAIBHAV
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Hotel Sales & Accounts Management
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-7 shadow-2xl">
          <h2 className="text-2xl font-semibold text-white">
            Welcome Back
          </h2>
          <p className="mb-7 mt-2 text-sm text-slate-400">
            Sign in to your account
          </p>

          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label className="mb-2 block text-sm text-slate-300">
                Email Address
              </label>
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm text-slate-300">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 pr-20 text-white outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-3 text-sm text-blue-400"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-800 bg-red-950 p-3 text-sm text-red-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-blue-600 py-3.5 font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {loading ? "Signing In..." : "LOGIN"}
            </button>
          </form>

          <p className="mt-7 text-center text-xs text-slate-500">
            Secure Access • HOTEL VAIBHAV
          </p>
        </div>

        <p className="mt-6 text-center text-xs text-slate-500">
          © 2026 HOTEL VAIBHAV. All Rights Reserved.
        </p>
      </div>
    </main>
  );
}
