# CodeQuest — Learning Game & Management Platform

CodeQuest keeps the original browser-based programming game, Phaser-style world/level editor, sprite studio, and student progress tracking, and adds a staff management dashboard.

## Requirements

- Node.js 18 or newer
- MongoDB Atlas database (or a local MongoDB instance)

## Setup

1. Extract the project and open a terminal in the project directory.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env` and set:
   - `MONGODB_URI`: your MongoDB Atlas connection string, including a database name such as `/codequest`.
   - `JWT_SECRET`: a long random secret (32+ characters recommended).
   - `ADMIN_NAME` and `ADMIN_PASSWORD`: initial administrator credentials. Password must be at least 8 characters.
   - `PORT`: optional, defaults to `3000`.
4. Start the server:
   ```bash
   npm start
   ```
5. Open:
   - Student game: `http://localhost:3000`
   - Management dashboard: `http://localhost:3000/dashboard`
   - Original level/sprite editor: `http://localhost:3000/admin`

The server listens on `0.0.0.0`, so devices on the same LAN can connect using the host computer's local IP address and the configured port. Configure the host firewall accordingly.

## Roles

- **Student**: self-registration, login, game access, progress persistence, online activity sessions.
- **Teacher**: own account created by staff/admin; can access the original game editor and manage educational levels/content.
- **Staff**: student and teacher account administration, courses, enrollments, attendance, payments, payroll records, and reports.
- **Admin**: staff capabilities plus audit log and full administrative access.

Student self-registration always creates a student role. Staff and teacher accounts must be created from the management dashboard. Never assign roles from a public registration form.

## Management modules

- Student profiles and account activation.
- Courses with default fees, billing model, and duration.
- Enrollments with monthly or one-time billing, dates, status, and agreed fee.
- Student payment transactions with partial payments/installments, methods, dates, references, and optional enrollment association. Monthly enrollments store their billing cadence and start/end dates; staff records each monthly installment manually. This build does not yet auto-generate recurring invoices or charge a payment gateway.
- Classroom attendance roster with present/absent/late/excused statuses and manual updates.
- Online activity sessions recorded at login and updated by a heartbeat while the game is open. Online activity is deliberately displayed separately from verified classroom attendance: a logged-in student is not necessarily physically in class.
- Teacher attendance, hours worked, hourly rates, and salary payment records.
- Overview and operational reports.

## Security and operational notes

- `.env` is ignored by Git. Do not commit database credentials or JWT secrets.
- The administrator account is created on first startup only. Restarting the server does not reset the administrator password. If `ADMIN_NAME` is already used by a non-admin account, startup stops with an explicit error instead of silently promoting that account.
- Passwords are hashed with bcrypt. Public student registration requires a password of at least 8 characters.
- JWT-protected routes enforce role checks on the server; hiding a button in the browser is not treated as authorization.
- Payment transactions are append-only in this version. Corrections should be handled as separately recorded adjustments/refunds in a future accounting iteration rather than editing historical transactions.
- This version records teacher hours and teacher payments separately. It does not automatically generate statutory payroll, tax, CNSS, or payslip calculations.
- Configure MongoDB Atlas Network Access and a least-privilege database user. Restrict production network access and deploy behind HTTPS.
- Back up MongoDB Atlas regularly before importing real student/payment data.

## Optional LPC character creator

For the existing “make your own hero” feature, clone the LPC generator into `./lpc`:

```bash
git clone --depth 1 https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator.git lpc
```

The folder should contain `sheet_definitions/` and `spritesheets/`. Keep the credits link visible; LPC art has its own licensing/attribution requirements.

## Database collections

The application uses `users`, `levels`, `meta`, `courses`, `enrollments`, `attendances`, `activitysessions`, `payments`, `teacherattendances`, `teacherpayments`, and `auditlogs` collections. Mongoose creates the declared indexes when the models initialize.
