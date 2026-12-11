# Progress

## 2026-12-12 — Unified auth fix (web + APK)

- Web and APK login trim company number and password before calling the API.
- Web session gateway trims credentials before forwarding to `/api/auth/login`.
- APK login error mapping no longer treats obsolete device-binding codes as primary failures; server messages and invalid-credentials 401 stay.
- Same credentials work on web and APK for non-BDE roles; BDE remains APK-only (enforced by backend).

## 2026-12-12 — Reset Password asks for the new password

- Employees List (website and APK): Reset Password opens a form for the new password and confirmation (minimum 6 characters).
- Reset sends `newPassword` to `/employees/:id/reset-password`; the employee signs in with their company number and that password.
- No temporary password is shown, and employee data and phone stay unchanged.

## 2026-12-11 — APK connected to the backend

- The APK signs in through `/auth/mobile-login` and identifies itself with `x-crm-client: apk`.
- Expo web on localhost uses the configured API URL, matching the installed APK.
- The login screen no longer asks for a device recovery code.

## 2026-12-11 — My Schools for Admin, Super Admin, and Zonal Manager

- The website menu shows My Schools for Admin, Super Admin, and Zonal Manager.
- Admin and Super Admin see one list with Zonal Manager and Assigned to columns, plus filters for Zonal Manager and BDE.
- A Zonal Manager sees their own schools and the schools of BDEs under them, with a BDE filter.
- Status counts follow the selected Zonal Manager and BDE filters.
- The APK menu shows the same My Schools view for those roles, with the same filters.
- Zonal Manager and the Zonal Manager / BDE filters use the assigned person's manager, or the Zonal Manager of the school zone when that link is missing.
