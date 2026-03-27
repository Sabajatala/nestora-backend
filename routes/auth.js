import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// Signup
router.post('/signup', async (req, res) => {
  const { name, email, password, role, university, nationality } = req.body;
  try {
    // Validate input
    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required' });
    }
    if (!/\S+@\S+\.\S+/.test(email)) {
      return res.status(400).json({ message: 'Invalid email format' });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' });
    }
    if (role && !['student', 'partner'].includes(role)) {
      return res.status(400).json({ message: 'Role must be student or partner' });
    }

    // Check for existing user
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({ message: 'Email already exists' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const user = new User({
      name,
      email,
      password: hashedPassword,
      role: role || 'student',
      university: university || '',
      nationality: nationality || '',
    });
    await user.save();

    // Generate JWT
    const token = jwt.sign({ userId: user._id, role: user.role }, process.env.JWT_SECRET, {
      expiresIn: '1d',
    });

    console.log('User signed up:', { userId: user._id, email, role }); // Debug
    res.status(201).json({ message: 'User created', token, role: user.role, userId: user._id });
  } catch (error) {
    console.error('Signup error:', error.message);
    res.status(500).json({ message: 'Server error: ' + error.message });
  }
});

// Login
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    console.log('Login attempt:', { email, headers: req.headers.authorization });
    const user = await User.findOne({ email });
    console.log('User found:', !!user);
    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }
    const isMatch = await user.matchPassword(password);
    console.log('Password match:', isMatch);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }
    const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '1d' });
    res.json({ token, role: user.role, userId: user._id });
  } catch (error) {
    console.error('Login error:', error.message);
    res.status(500).json({ message: error.message });
  }
});

// backend/routes/auth.js
router.get('/me', protect, async (req, res) => {
  const user = await User.findById(req.user._id).select('-password');
  res.json(user);
});

export default router;



// import express from 'express';
// import bcrypt from 'bcryptjs';
// import jwt from 'jsonwebtoken';
// import User from '../models/User.js';

// const router = express.Router();

// router.post('/signup', async (req, res) => {
//   const { name, email, password, role, university, nationality } = req.body;
//   try {
//     if (role === 'admin') {
//       return res.status(403).json({ message: 'Admin accounts cannot be created via signup' });
//     }

//     let user = await User.findOne({ email });
//     if (user) {
//       return res.status(400).json({ message: 'User already exists' });
//     }

//     const hashedPassword = await bcrypt.hash(password, 10);
//     user = new User({
//       name,
//       email,
//       password: hashedPassword,
//       role: role || 'student',
//       university: university || '',
//       nationality: nationality || ''
//     });

//     await user.save();

//     const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '1d' });
//     res.status(201).json({ message: 'User created', token, role: user.role, userId: user._id });
//   } catch (error) {
//     console.error('Signup error:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// router.post('/login', async (req, res) => {
//   const { email, password } = req.body;
//   try {
//     console.log('Login attempt:', { email, headers: req.headers.authorization });
//     const user = await User.findOne({ email });
//     console.log('User found:', !!user);
//     if (!user) {
//       return res.status(401).json({ message: 'Invalid credentials' });
//     }
//     const isMatch = await user.matchPassword(password);
//     console.log('Password match:', isMatch);
//     if (!isMatch) {
//       return res.status(401).json({ message: 'Invalid credentials' });
//     }
//     const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: '1d' });
//     res.json({ token, role: user.role, userId: user._id });
//   } catch (error) {
//     console.error('Login error:', error.message);
//     res.status(500).json({ message: error.message });
//   }
// });

// export default router;