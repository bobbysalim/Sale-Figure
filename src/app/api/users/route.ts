import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { supabaseAdmin } from "@/lib/supabase-admin";



const OWNER_EMAIL = "bobbysalim@gmail.com";

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          },
        },
      }
    );

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Please login first." },
        { status: 401 }
      );
    }

    const { data: profile, error: profileError } = await supabase
      .from("user_profiles")
      .select("role, is_active")
      .eq("id", user.id)
      .single();

    if (profileError || !profile || !profile.is_active) {
      return NextResponse.json(
        { error: "Active user profile not found." },
        { status: 403 }
      );
    }

    const { data: ownPermissions } = await supabase
      .from("user_permissions")
      .select("*")
      .eq("user_id", user.id)
      .single();

    const isOwner =
      user.email?.toLowerCase() === OWNER_EMAIL.toLowerCase();

    const isAdmin = profile.role === "admin";

    const canCreateUser =
      isAdmin || ownPermissions?.can_create_user === true;

    if (!canCreateUser) {
      return NextResponse.json(
        { error: "You do not have permission to create users." },
        { status: 403 }
      );
    }

    const body = await request.json();

    const fullName = String(body.full_name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const requestedRole = body.role === "admin" ? "admin" : "viewer";

    if (!fullName || !email || !password) {
      return NextResponse.json(
        { error: "Name, email and password are required." },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must contain at least 8 characters." },
        { status: 400 }
      );
    }

    if (requestedRole === "admin" && !isOwner) {
      return NextResponse.json(
        { error: "Only Owner Admin can create another Admin." },
        { status: 403 }
      );
    }

    const requestedPermissions = body.permissions || {};

    const permissionNames = [
      "can_new_entry",
      "can_view",
      "can_download_report",
      "can_modify",
      "can_create_user",
    ] as const;

    const permissions: Record<string, boolean> = {};

    for (const permission of permissionNames) {
      const requested = requestedPermissions[permission] === true;

      const allowed =
        isAdmin || ownPermissions?.[permission] === true;

      permissions[permission] = requested && allowed;
    }

    if (requestedRole === "admin") {
      for (const permission of permissionNames) {
        permissions[permission] = true;
      }
    }

    const { data: createdUser, error: createError } =
      await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
        },
      });

    if (createError || !createdUser.user) {
      return NextResponse.json(
        { error: createError?.message || "User creation failed." },
        { status: 400 }
      );
    }

    const newUserId = createdUser.user.id;

    const { error: updateProfileError } = await supabaseAdmin
      .from("user_profiles")
      .update({
        full_name: fullName,
        role: requestedRole,
        is_active: true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", newUserId);

    if (updateProfileError) {
      await supabaseAdmin.auth.admin.deleteUser(newUserId);

      return NextResponse.json(
        { error: updateProfileError.message },
        { status: 500 }
      );
    }

    const { error: updatePermissionError } = await supabaseAdmin
      .from("user_permissions")
      .update({
        ...permissions,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", newUserId);

    if (updatePermissionError) {
      await supabaseAdmin.auth.admin.deleteUser(newUserId);

      return NextResponse.json(
        { error: updatePermissionError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "User created successfully.",
      user: {
        id: newUserId,
        full_name: fullName,
        email,
        role: requestedRole,
        permissions,
      },
    });
  } catch (error) {
        console.error("User creation error:", error);

    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}