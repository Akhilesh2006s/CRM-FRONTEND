const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');

test('web and mobile reset screens show a one-time password and block the app', () => {
  const resetScreens = [
    'app/dashboard/employees/active/page.tsx',
    'app/dashboard/training/trainers/active/page.tsx',
    'mobile-view/src/screens/Employees/EmployeesActiveScreen.tsx',
  ].map((file) => fs.readFileSync(path.join(root, file), 'utf8'));
  for (const source of resetScreens) {
    assert.equal(source.includes('Password123'), false);
    assert.equal(source.includes('temporaryPassword'), true);
  }
  assert.equal(fs.readFileSync(path.join(root, 'app/dashboard/layout.tsx'), 'utf8').includes('mustChangePassword'), true);
  assert.equal(fs.readFileSync(path.join(root, 'mobile-view/App.tsx'), 'utf8').includes('mustChangePassword'), true);
  assert.equal(
    fs.readFileSync(path.join(root, 'components/auth/SignInLanding.tsx'), 'utf8').includes("'/dashboard/settings/password'"),
    true,
  );
  for (const file of [
    'components/employees/EmployeeForm.tsx',
    'app/dashboard/executive-managers/new/page.tsx',
    'app/dashboard/products/vendors/new/page.tsx',
    'app/dashboard/training/trainers/new/page.tsx',
    'mobile-view/src/screens/Employees/EmployeeNewScreen.tsx',
    'mobile-view/src/screens/ExecutiveManagers/ExecutiveManagerNewScreen.tsx',
  ]) {
    assert.equal(fs.readFileSync(path.join(root, file), 'utf8').includes('Password123'), false);
  }
});
