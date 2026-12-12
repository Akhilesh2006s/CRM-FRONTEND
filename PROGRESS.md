# Progress

## 2026-12-12 — Finance approval remarks are optional

- Create Expense already lets the employee leave remarks blank. The server now accepts that.
- On Finance approval, remarks stay optional even when the final amount changes.
- Reject still asks for remarks.

## 2026-12-12 — Pending Expenses List is on every employee dashboard

- Website and the app show Pending Expenses List for every employee login, including Trainer.
- The list shows expenses assigned to that person, so a trainer can approve a BDE expense Admin delegated to them.
- Own pending claims stay under My Expenses. The approval queue is the separate Pending Expenses List.

## 2026-12-12 — Pending Expenses can reassign the first approver

- On Pending Expenses List, Admin and Super Admin can assign a Pending expense to another employee.
- After assignment, the status shows the new first approver. The earlier approver no longer has that expense.
- Finance approval is unchanged and still starts only after the first approval.

## 2026-12-12 — My Field Day shows check-in, check-out, and lead created

- My Field Day lists each school visit as Checked in or Checked out, with the times, duration, and the checkout GPS point.
- A new school lead is listed as Lead created, with the submit time and the GPS point captured on submit. It is not shown as a school visit.
- Create New School Lead still captures location and does not check the employee in or out. It can be submitted before Start Day or after End Day, and it does not need office field-work approval.
- If the employee is checked in at a school, a new lead cannot be created until that school is checked out.
- Follow-up Leads stay unchanged. Submit & Check Out remains the school check-out.

## 2026-12-12 — My Field Day drops visit entries and checkout; new school lead saves from current GPS

- On My Field Day, a checked-in BDE no longer sees Purpose of visit, the purpose tags, Remarks, Submit & Check Out, or Forgot to check out.
- Check in, the checked-in school, and locked road distance stay. Follow-up Leads and the school card still use Submit & Check Out.
- Add New School saves the lead with the current GPS location. Start Day, field-work approval, and school check-in are no longer required to create the lead.
- Follow-up Leads still requires Start Day, field-work approval on an office day, and check-in at that school.

## 2026-12-12 — School visit form hides school update fields

- After check-in, the visit form no longer shows School update: books distributed, client verified books, programs started, training, pages completed, or final remarks.
- Purpose of visit still appears on My Field Day and the school card. Follow-up Leads still hide purpose.
- Submit & Check Out is unchanged.

## 2026-12-12 — Assigned tickets open for the department the coordinator chose

- Coordinator, Senior Coordinator, Admin, and Super Admin see every raised ticket and can assign or solve it.
- Those ticket pages stay open for Coordinator, Senior Coordinator, and Admin even when the saved permission list is missing the inbox key.
- Finance Manager and HR Manager can open Assigned Tickets, see only tickets assigned to them, and mark those tickets solved.
- Senior Coordinator website menu includes View Tickets.

## 2026-12-12 — Follow-up check-in popup says checked in only

- After check-in from Follow-up Leads, the popup says Checked in and the school name.
- Locked road distance and its kilometre figure are not shown in that popup or on the follow-up lead card.

## 2026-12-12 — Follow-up Leads hide school update fields

- Follow-up Leads no longer shows School update: books distributed, client verified books, programs started, pages completed, and final remarks.
- Submit & Check Out stays. My Field Day still shows the school update fields.

## 2026-12-12 — BDE My Field Day hides payable route details

- BDE login on My Field Day no longer shows the Payable route card: planned km, reviewed GPS, payable km, pending verification lines, and each school leg.
- Check in, school visits, and the Today list stay the same. Admin and trainer views of the payable route are unchanged.

## 2026-12-12 — Edit Lead success shows as a popup

- After Update Lead Details, “Lead details updated successfully.” opens in the center of the screen.
- The popup keeps Back to Follow-up. Close returns to the edit form. The top banner is removed.

## 2026-12-12 — School check-in no longer crashes on setVehicle

- Follow-up and school check-in crashed with “setVehicle is not defined” after the Bike/Car picker was removed.
- Check-in still loads the bike route preview. The missing travel-mode setter is no longer referenced.

## 2026-12-12 — Follow-up Leads keep each product status

- Follow-up Leads product status lists Hot, Warm, Not Interested, Yet to Visit, and Visit Again, same as Leads. Previous Hot/Warm limits are removed.
- Each product keeps the status saved on that product. The school’s overall Hot status is not copied onto every product.
- Website and APK follow-up forms use the same rule. Last year’s renewal products still use Renewal / Not Renewal.

## 2026-12-12 — Bike route everywhere; Create Expense pays entered km

- Field check-in, Field Day, and Add New School use the bike route. Bike/Car is chosen only on Create Expense.
- Create Expense pays the kilometres entered times the Super Admin Bike or Car rate. GPS and bike shortest distance stay read-only.
- Web and APK show entered km minus bike shortest distance on Create Expense and on manager / finance review.

## 2026-12-12 — APK Add New School hides Start Day / expense banners

- Add New School no longer shows Start Day or expense instructional banners on the form.
- Start Day, Bike/Car, GPS on create, and create-time checks are unchanged.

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
