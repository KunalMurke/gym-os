# GYM OS — Branded Supabase Email Templates

Configure these in **Supabase Dashboard → Authentication → Email Templates** (Sender: `GYM OS <gymosnotifications@gmail.com>`).

## 1. Invite User (Gym Owner & Staff Invitations)
**Subject**: `You're invited to GYM OS — Set up your account`
```html
<div style="font-family:Inter,Arial,sans-serif;background:#090B0A;color:#F4F6F1;padding:32px 16px;">
  <div style="max-width:480px;margin:0 auto;background:#121613;border:1px solid rgba(255,255,255,0.1);border-radius:16px;padding:28px;">
    <p style="color:#C6FF38;font-size:12px;font-weight:700;letter-spacing:0.15em;margin:0 0 8px;">GYM OS</p>
    <h1 style="font-size:20px;margin:0 0 12px;color:#F4F6F1;">Set up your GYM OS account</h1>
    <p style="font-size:14px;line-height:1.5;color:#8C968D;margin:0 0 24px;">
      You have been invited to access your gym workspace on GYM OS. Click below to set your password and sign in.
    </p>
    <a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#C6FF38;color:#090B0A;font-weight:700;font-size:14px;text-decoration:none;padding:12px 24px;border-radius:10px;">
      Set Up Password
    </a>
    <p style="font-size:12px;color:#8C968D;margin:24px 0 0;">
      If you did not expect this invitation, you can safely ignore this email.
    </p>
  </div>
</div>
```

## 2. Reset Password (Password Recovery)
**Subject**: `Reset your GYM OS password`
```html
<div style="font-family:Inter,Arial,sans-serif;background:#090B0A;color:#F4F6F1;padding:32px 16px;">
  <div style="max-width:480px;margin:0 auto;background:#121613;border:1px solid rgba(255,255,255,0.1);border-radius:16px;padding:28px;">
    <p style="color:#C6FF38;font-size:12px;font-weight:700;letter-spacing:0.15em;margin:0 0 8px;">GYM OS</p>
    <h1 style="font-size:20px;margin:0 0 12px;color:#F4F6F1;">Reset your password</h1>
    <p style="font-size:14px;line-height:1.5;color:#8C968D;margin:0 0 24px;">
      We received a request to reset your GYM OS password. Click below to choose a new password.
    </p>
    <a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#C6FF38;color:#090B0A;font-weight:700;font-size:14px;text-decoration:none;padding:12px 24px;border-radius:10px;">
      Reset Password
    </a>
    <p style="font-size:12px;color:#8C968D;margin:24px 0 0;">
      If you did not request a password reset, you can safely ignore this email.
    </p>
  </div>
</div>
```
