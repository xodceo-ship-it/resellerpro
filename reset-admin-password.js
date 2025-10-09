import bcrypt from 'bcryptjs';
import db from './dist/db.js';

async function resetAdminPassword() {
  try {
    // Hash the new password
    const newPassword = 'admin123';
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    
    // Update the Admin user's password
    const result = db.prepare("UPDATE users SET password_hash = ? WHERE username = 'Admin'").run(hashedPassword);
    
    if (result.changes > 0) {
      console.log('✅ Admin password reset successfully!');
      console.log('Username: Admin');
      console.log('Password: admin123');
    } else {
      console.log('❌ No Admin user found to update');
    }
  } catch (error) {
    console.error('Error resetting password:', error);
  }
}

resetAdminPassword();
