import bcrypt from 'bcryptjs';
import User from '../models/User.js';

const initAdmin = async () => {
  try {
    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;

    if (!adminEmail || !adminPassword) {
      console.error('ADMIN_EMAIL and ADMIN_PASSWORD must be defined in .env');
      return;
    }

    // Delete all Admin accounts except the one matching ADMIN_EMAIL
    await User.deleteMany({ role: 'admin', email: { $ne: adminEmail } });
    console.log('Deleted all Admin accounts except:', adminEmail);

    // Check if Admin exists
    let admin = await User.findOne({ email: adminEmail });
    if (!admin) {
      // Create Admin
      const hashedPassword = await bcrypt.hash(adminPassword, 10);
      admin = new User({
        name: 'Admin User',
        email: adminEmail,
        password: hashedPassword,
        role: 'admin',
        university: '',
        nationality: ''
      });
      await admin.save();
      console.log('Admin account created:', adminEmail);
    } else {
      // Always reset password to ensure it matches .env
      const hashedPassword = await bcrypt.hash(adminPassword, 10);
      admin.password = hashedPassword;
      admin.role = 'admin';
      await admin.save();
      console.log('Updated Admin account and password:', adminEmail);
    }

    // Verify single Admin
    const adminCount = await User.countDocuments({ role: 'admin' });
    console.log('Total Admin accounts:', adminCount);
  } catch (error) {
    console.error('Error initializing Admin:', error.message);
  }
};

export default initAdmin;