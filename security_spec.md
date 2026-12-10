# Security Specification — EVD Prescription Management Software

## 1. Data Invariants
1. Every clinical record (patient, appointment, prescription, drug, diagnosis, template, attachment, follow-up, audit log) is strictly scoped under `/clinics/{clinicId}/...`. Cross-clinic read or write is impossible.
2. User identity and role authorization are sourced strictly from `/clinics/{clinicId}/members/{request.auth.uid}` (`isActive == true`), never from client-supplied claims or `/users/{uid}` profile documents.
3. Only `super_admin` can modify clinic settings, create/update/remove staff members, manage master drug/diagnosis databases, or delete clinical records.
4. Only `super_admin` or `doctor` can create, edit, approve, or amend prescriptions. Receptionists and assistants cannot approve or modify prescriptions.
5. Approved prescriptions (`status == 'approved'`) cannot be silently overwritten; modifications require creating an amendment (`status == 'amended'`, `version == existing.version + 1`) along with an immutable revision document.
6. Audit logs (`/clinics/{clinicId}/auditLogs/{logId}`) are append-only (`allow update, delete: if false`).
7. All document IDs match `^[a-zA-Z0-9_-]+$` and `<= 128` chars; all strings and arrays enforce strict size bounds; timestamps (`createdAt`, `updatedAt`) match `request.time`.

## 2. Adversarial Payloads Blocked by Rules
1. **Cross-Clinic Read/List**: User from Clinic A attempts to `get` or `list` `/clinics/clinic_B/patients`. Blocked by `isActiveMember(clinicId)`.
2. **Self-Role Escalation**: Receptionist attempts `update` on `/clinics/clinic_A/members/{uid}` changing `role` to `doctor` or `super_admin`. Blocked because only `isSuperAdmin(clinicId)` may update member roles.
3. **Receptionist Prescription Approval**: Receptionist attempts `create` or `update` on `/clinics/clinic_A/prescriptions/{rxId}` with `status: 'approved'`. Blocked by `isDoctorOrAdmin(clinicId)`.
4. **Silent Overwrite of Approved Rx**: Doctor attempts `update` on an `approved` prescription keeping `version: 1` and `status: 'approved'`. Blocked because approved/amended documents require `version == existing.version + 1` and `status == 'amended'`.
5. **Shadow Field Injection**: Attacker includes extra unapproved key (`isVerified: true`) in patient creation payload. Blocked by `data.keys().hasOnly(...)`.
6. **ID Poisoning**: Attacker writes document with 500-char ID or path traversal characters. Blocked by `isValidId(id)`.
7. **Unbounded Array / Payload Bloat**: Attacker sends 500 allergies or 50KB patient name string. Blocked by `.size()` bounds.
8. **Spoofed Actor in Audit Log**: User creates audit log with `actorUid` set to another doctor's UID. Blocked by `incoming().actorUid == request.auth.uid`.
9. **Audit Log Tampering**: Super Admin or Doctor attempts to `update` or `delete` an audit log entry. Blocked by `allow update, delete: if false`.
10. **Unverified Email Access**: Unverified auth token attempts write. Blocked by `request.auth.token.email_verified == true`.
11. **Invite Hijacking**: User B attempts to claim an invite belonging to User A's email. Blocked by `request.auth.token.email == existing().email`.
12. **Client Timestamp Forgery**: Client sends forged past `createdAt` timestamp. Blocked by `incoming().createdAt == request.time`.
