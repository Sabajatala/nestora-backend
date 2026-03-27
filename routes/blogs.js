import express from 'express';
import Blog from '../models/Blog.js';
import { protect, restrictTo } from '../middleware/auth.js';

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    const blogs = await Blog.find({}).populate('createdBy', 'name email');
    console.log('Blogs fetched:', blogs.map(b => ({ id: b._id, title: b.title }))); // Debug
    res.json(blogs);
  } catch (error) {
    console.error('Get blogs error:', error.message);
    res.status(500).json({ message: error.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const blog = await Blog.findById(req.params.id).populate('createdBy', 'name email');
    if (!blog) return res.status(404).json({ message: 'Blog not found' });
    console.log('Blog fetched:', { id: blog._id, title: blog.title }); // Debug
    res.json(blog);
  } catch (error) {
    console.error('Get blog error:', error.message);
    res.status(500).json({ message: error.message });
  }
});

router.post('/', protect, restrictTo('admin'), async (req, res) => {
  const { title, date, excerpt, content, reads, category } = req.body;
  try {
    if (!title || !date || !excerpt || !content) {
      return res.status(400).json({ message: 'Title, date, excerpt, and content are required' });
    }
    const blog = new Blog({
      title,
      date,
      excerpt,
      content,
      reads: reads || 0,
      category: category || 'Properties',
      createdBy: req.user._id,
    });
    await blog.save();
    console.log('Blog created:', { id: blog._id, title, createdBy: req.user._id }); // Debug
    res.status(201).json(blog);
  } catch (error) {
    console.error('Add blog error:', error.message);
    res.status(500).json({ message: error.message });
  }
});

router.delete('/:id', protect, restrictTo('admin'), async (req, res) => {
  try {
    const blog = await Blog.findById(req.params.id);
    if (!blog) return res.status(404).json({ message: 'Blog not found' });
    await Blog.findByIdAndDelete(req.params.id);
    console.log('Blog deleted:', { id: req.params.id }); // Debug
    res.json({ message: 'Blog deleted' });
  } catch (error) {
    console.error('Delete blog error:', error.message);
    res.status(500).json({ message: error.message });
  }
});

export default router;