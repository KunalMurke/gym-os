# Secure local password setup for kunalmurke08@gmail.com (no password stored or logged)
$ErrorActionPreference = "Stop"

$envLines = Get-Content .env.local
foreach ($l in $envLines) {
  if ($l -match '^([^=]+)=(.*)$') {
    [Environment]::SetEnvironmentVariable($matches[1], $matches[2], 'Process')
  }
}

Write-Host "Fetching Supabase admin key..." -ForegroundColor Cyan
$keys = npx supabase projects api-keys --project-ref tjerwtdenkdojzwkufxs -o json | ConvertFrom-Json
$srk = ($keys | Where-Object { $_.name -eq 'service_role' }).api_key
$env:SUPABASE_SERVICE_ROLE_KEY = $srk

$sec = Read-Host -AsSecureString "Enter new password for kunalmurke08@gmail.com (min 8 chars)"
$bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
$plain = [System.Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
[System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)

if ($plain.Length -lt 8) {
  Write-Error "Password must be at least 8 characters."
  exit 1
}

$env:TEMP_SUPERADMIN_PW = $plain
$plain = $null

node -e "
const { createClient } = require('@supabase/supabase-js');
const admin = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false }
});
(async () => {
  const { error } = await admin.auth.admin.updateUserById('18f783a1-285f-4647-a374-6b49465084e3', {
    password: process.env.TEMP_SUPERADMIN_PW,
    email_confirm: true
  });
  if (error) {
    console.error('Failed:', error.message);
    process.exit(1);
  }
  console.log('Password updated successfully for kunalmurke08@gmail.com.');
})();
"
$env:TEMP_SUPERADMIN_PW = $null
$env:SUPABASE_SERVICE_ROLE_KEY = $null
