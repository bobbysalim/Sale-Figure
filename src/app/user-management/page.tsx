"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

const OWNER_EMAIL = "bobbysalim@gmail.com";

const permissionLabels = [
  { key: "can_new_entry", label: "New Entry" },
  { key: "can_view", label: "View Records" },
  { key: "can_download_report", label: "Download Reports" },
  { key: "can_modify", label: "Modify Records" },
  { key: "can_create_user", label: "Create Users" },
] as const;

type PermissionKey = (typeof permissionLabels)[number]["key"];
type Permissions = Record<PermissionKey, boolean>;

const defaultPermissions: Permissions = {
  can_new_entry: false,
  can_view: true,
  can_download_report: false,
  can_modify: false,
  can_create_user: false,
};

export default function UserManagementPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "viewer">("viewer");
  const [permissions, setPermissions] = useState<Permissions>(defaultPermissions);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    async function checkAccess() {
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        router.replace("/login");
        return;
      }

      const { data: profile } = await supabase
        .from("user_profiles")
        .select("role, is_active")
        .eq("id", user.id)
        .single();

      if (!profile || !profile.is_active) {
        router.replace("/login");
        return;
      }

      const owner = user.email?.toLowerCase() === OWNER_EMAIL.toLowerCase();
      setIsOwner(owner);

      const { data: permission } = await supabase
        .from("user_permissions")
        .select("can_create_user")
        .eq("user_id", user.id)
        .single();

      if (profile.role !== "admin" && permission?.can_create_user !== true) {
        router.replace("/dashboard");
        return;
      }

      setAllowed(true);
      setLoading(false);
    }

    checkAccess();
  }, [router]);

  function updatePermission(key: PermissionKey, checked: boolean) {
    setPermissions((previous) => ({ ...previous, [key]: checked }));
  }

  async function createUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setErrorMessage("");
    setSaving(true);

    try {
      const response = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          email,
          password,
          role,
          permissions,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "User creation failed.");
      }

      setMessage("User created successfully!");
      setFullName("");
      setEmail("");
      setPassword("");
      setRole("viewer");
      setPermissions(defaultPermissions);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Something went wrong."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading || !allowed) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-white text-red-700">
        Loading User Management...
      </main>
    );
  }

  const inputClass =
    "w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100";

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="relative flex items-center justify-between bg-red-700 px-6 py-5 shadow-lg">
        <div>
          <h1 className="text-2xl font-extrabold tracking-wider text-white">
            HOTEL VAIBHAV
          </h1>
          <p className="text-xs text-red-100">USER MANAGEMENT</p>
        </div>

        <img
          src="/hotel-vaibhav-logo.png"
          alt="Hotel Vaibhav Bhagalpur"
          className="absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full object-contain shadow-md"
        />

        <button
          onClick={() => router.push("/dashboard")}
          className="rounded-lg bg-white px-5 py-2 font-bold text-red-700 hover:bg-red-50"
        >
          Back to Dashboard
        </button>
      </header>

      <section className="mx-auto max-w-3xl p-5 py-10">
        <div className="mb-7">
          <h2 className="text-2xl font-bold text-red-800">
            User Management
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Create new users and assign permissions.
          </p>
          <div className="mt-3 h-1 w-16 rounded bg-red-600" />
        </div>

        <form
          onSubmit={createUser}
          className="space-y-6 rounded-2xl border border-red-100 bg-white p-6 shadow-md md:p-8"
        >
          <h3 className="border-b border-red-100 pb-4 text-xl font-bold text-red-800">
            Create New User
          </h3>

          <div>
            <label className="mb-2 block text-sm font-semibold">Full Name</label>
            <input required value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Enter full name" className={inputClass} />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold">Email Address</label>
            <input required type="email" value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter email address" className={inputClass} />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold">Password</label>
            <input required type="password" minLength={8} value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters" className={inputClass} />
          </div>

          <div>
            <label className="mb-2 block text-sm font-semibold">User Role</label>
            <select value={role}
              onChange={(e) => setRole(e.target.value as "admin" | "viewer")}
              className={inputClass}>
              <option value="viewer">Viewer</option>
              {isOwner && <option value="admin">Admin</option>}
            </select>
            {!isOwner && (
              <p className="mt-2 text-xs text-slate-500">
                Only Owner Admin can create another Admin.
              </p>
            )}
          </div>

          <div className="rounded-xl border border-red-100 bg-red-50/50 p-5">
            <h3 className="mb-4 font-bold text-red-800">User Permissions</h3>

            <div className="space-y-4">
              {permissionLabels.map((item) => (
                <label key={item.key}
                  className="flex cursor-pointer items-center justify-between rounded-lg bg-white p-3">
                  <span className="text-sm font-medium">{item.label}</span>
                  <input type="checkbox"
                    checked={permissions[item.key]}
                    onChange={(e) => updatePermission(item.key, e.target.checked)}
                    className="h-5 w-5 accent-red-600" />
                </label>
              ))}
            </div>
          </div>

          {message && (
            <div className="rounded-lg bg-green-50 p-3 text-sm font-medium text-green-700">
              {message}
            </div>
          )}

          {errorMessage && (
            <div className="rounded-lg bg-red-50 p-3 text-sm font-medium text-red-700">
              {errorMessage}
            </div>
          )}

          <button type="submit" disabled={saving}
            className="w-full rounded-lg bg-red-700 py-3 font-bold text-white shadow-md hover:bg-red-800 disabled:opacity-50">
            {saving ? "Creating User..." : "Create User"}
          </button>
        </form>

        <footer className="mt-8 text-center text-xs text-slate-400">
          HOTEL VAIBHAV © 2026 | Hotel Management System
        </footer>
      </section>
    </main>
  );
}