import express from 'express';
import Property from '../models/Property.js';
import { protect, restrictTo } from '../middleware/auth.js';
import { v2 as cloudinary } from 'cloudinary';
import { unlink } from 'fs/promises';
import multer from 'multer';

const router = express.Router();
const upload = multer({ dest: 'temp/' });

const configureCloudinary = () => {
  const required = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
  const missing = required.filter(v => !process.env[v]);
  if (missing.length) {
    throw new Error(`Missing Cloudinary env vars: ${missing.join(', ')}`);
  }
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
};

/* ─────── GET ALL ─────── */
router.get('/', async (req, res) => {
  const { query, price, amenities, type, rental, country } = req.query;
  const filter = {};

  if (query) {
    filter.$or = [
      { city: { $regex: query, $options: 'i' } },
      { name: { $regex: query, $options: 'i' } },
      { address: { $regex: query, $options: 'i' } },
    ];
  }
  if (price) filter.price = { $lte: Number(price) };
  if (amenities) filter.amenities = { $all: amenities.split(',') };
  if (type || rental) filter.listingType = type || rental;
  if (country) filter.country = country;

  try {
    const properties = await Property.find(filter).populate('owner', 'name email');
    res.json(properties);
  } catch (e) {
    res.status(500).json({ message: 'Server error', details: e.message });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const property = await Property.findById(req.params.id).populate('owner', 'name email');
    if (!property) return res.status(404).json({ message: 'Property not found' });
    res.json(property);
  } catch (e) {
    res.status(500).json({ message: 'Server error', details: e.message });
  }
});

/* ─────── CREATE (photos + videos) ─────── */
router.post(
  '/',
  protect,
  restrictTo('partner'),
  upload.array('files', 10),
  async (req, res) => {
    const { name, address, city, price, description, amenities, listingType, country } = req.body;

    // ---- validation ----
    if (!name || !address || !city || !price || !description || !listingType || !country) {
      return res.status(400).json({ message: 'All fields including country are required' });
    }
    if (!['rent', 'sale'].includes(listingType)) {
      return res.status(400).json({ message: 'listingType must be rent or sale' });
    }
    if (!['usa', 'uk', 'germany', 'pakistan'].includes(country)) {
      return res.status(400).json({ message: 'Invalid country' });
    }

    let photos = [];
    let videos = [];

    if (req.files?.length) {
      configureCloudinary();
      for (const file of req.files) {
        try {
          const result = await cloudinary.uploader.upload(file.path, {
            folder: 'student-rentals/properties',
            resource_type: file.mimetype.startsWith('video/') ? 'video' : 'image',
            upload_preset: 'student-rentals',
          });

          if (file.mimetype.startsWith('image/')) photos.push(result.secure_url);
          else if (file.mimetype.startsWith('video/')) videos.push(result.secure_url);

          await unlink(file.path).catch(() => {});
        } catch (upErr) {
          console.error('Cloudinary upload error:', upErr);
        }
      }
    }

    const property = new Property({
      name,
      address,
      city,
      price: Number(price),
      description,
      amenities: amenities ? amenities.split(',').map(a => a.trim()) : [],
      photos,
      videos,
      owner: req.user._id,
      listingType,
      country,
    });

    await property.save();
    res.status(201).json(property);
  }
);

/* ─────── UPDATE ─────── */
router.put(
  '/:id',
  protect,
  restrictTo('partner'),
  upload.array('files', 10),
  async (req, res) => {
    const { name, address, city, price, description, amenities, listingType, country } = req.body;

    const property = await Property.findById(req.params.id);
    if (!property) return res.status(404).json({ message: 'Property not found' });
    if (property.owner.toString() !== req.user._id.toString())
      return res.status(403).json({ message: 'Access denied' });

    let photos = property.photos;
    let videos = property.videos;

    if (req.files?.length) {
      configureCloudinary();
      photos = [];
      videos = [];

      for (const file of req.files) {
        const result = await cloudinary.uploader.upload(file.path, {
          folder: 'student-rentals/properties',
          resource_type: file.mimetype.startsWith('video/') ? 'video' : 'image',
          upload_preset: 'student-rentals',
        });

        if (file.mimetype.startsWith('image/')) photos.push(result.secure_url);
        else if (file.mimetype.startsWith('video/')) videos.push(result.secure_url);

        await unlink(file.path).catch(() => {});
      }
    }

    const updated = await Property.findByIdAndUpdate(
      req.params.id,
      {
        name: name || property.name,
        address: address || property.address,
        city: city || property.city,
        price: price ? Number(price) : property.price,
        description: description || property.description,
        amenities: amenities
          ? amenities.split(',').map(a => a.trim())
          : property.amenities,
        photos,
        videos,
        listingType: listingType || property.listingType,
        country: country || property.country,
      },
      { new: true }
    );

    res.json(updated);
  }
);

/* ─────── DELETE ─────── */
router.delete('/:id', protect, restrictTo('partner', 'admin'), async (req, res) => {
  const property = await Property.findById(req.params.id);
  if (!property) return res.status(404).json({ message: 'Property not found' });
  if (property.owner.toString() !== req.user._id.toString() && req.user.role !== 'admin')
    return res.status(403).json({ message: 'Access denied' });

  configureCloudinary();
  for (const url of [...property.photos, ...property.videos]) {
    const publicId = url.split('/').slice(-2).join('/').split('.')[0];
    const resourceType = url.includes('.mp4') || url.includes('.webm') ? 'video' : 'image';
    await cloudinary.uploader
      .destroy(`student-rentals/properties/${publicId}`, { resource_type: resourceType })
      .catch(() => {});
  }

  await Property.findByIdAndDelete(req.params.id);
  res.json({ message: 'Property deleted' });
});

export default router;



// // backend/routes/properties.js
// import express from 'express';
// import Property from '../models/Property.js';
// import { protect, restrictTo } from '../middleware/auth.js';
// import { v2 as cloudinary } from 'cloudinary';
// import { unlink } from 'fs/promises';
// import multer from 'multer';

// const router = express.Router();
// const upload = multer({ dest: 'temp/' });

// const configureCloudinary = () => {
//   const requiredEnvVars = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
//   const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);
//   if (missingVars.length > 0) {
//     throw new Error(`Missing Cloudinary environment variables: ${missingVars.join(', ')}`);
//   }
//   cloudinary.config({
//     cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
//     api_key: process.env.CLOUDINARY_API_KEY,
//     api_secret: process	.env.CLOUDINARY_API_SECRET,
//   });
// };

// // GET /api/properties
// router.get('/', async (req, res) => {
//   const { query, price, amenities, type, rental, country } = req.query;
//   let filter = {};

//   if (query) {
//     filter.$or = [
//       { city: { $regex: query, $options: 'i' } },
//       { name: { $regex: query, $options: 'i' } },
//       { address: { $regex: query, $options: 'i' } },
//     ];
//   }
//   if (price) filter.price = { $lte: Number(price) };
//   if (amenities) filter.amenities = { $all: amenities.split(',') };
//   if (type || rental) filter.listingType = type || rental;
//   if (country) filter.country = country; // NEW: filter by country

//   try {
//     const properties = await Property.find(filter).populate('owner', 'name email');
//     res.json(properties);
//   } catch (error) {
//     res.status(500).json({ message: 'Server error', details: error.message });
//   }
// });

// router.get('/:id', async (req, res) => {
//   try {
//     const property = await Property.findById(req.params.id).populate('owner', 'name email');
//     if (!property) return res.status(404).json({ message: 'Property not found' });
//     res.json(property);
//   } catch (error) {
//     res.status(500).json({ message: 'Server error', details: error.message });
//   }
// });

// // POST /api/properties – supports photos + videos
// router.post('/', protect, restrictTo('partner'), upload.array('files', 10), async (req, res) => {
//   const { name, address, city, price, description, amenities, listingType, country } = req.body;

//   try {
//     if (!name || !address || !city || !price || !description || !listingType || !country) {
//       return res.status(400).json({ message: 'All fields including country are required' });
//     }
//     if (!['rent', 'sale'].includes(listingType)) {
//       return res.status(400).json({ message: 'listingType must be rent or sale' });
//     }
//     if (!['usa', 'uk', 'germany', 'pakistan'].includes(country)) {
//       return res.status(400).json({ message: 'Invalid country' });
//     }

//     let photos = [];
//     let videos = [];

//     if (req.files && req.files.length > 0) {
//       configureCloudinary();
//       for (const file of req.files) {
//         try {
//           const result = await cloudinary.uploader.upload(file.path, {
//             folder: 'student-rentals/properties',
//             resource_type: file.mimetype.startsWith('video/') ? 'video' : 'image',
//             upload_preset: 'student-rentals',
//           });

//           if (file.mimetype.startsWith('image/')) {
//             photos.push(result.secure_url);
//           } else if (file.mimetype.startsWith('video/')) {
//             videos.push(result.secure_url);
//           }

//           await unlink(file.path).catch(() => {});
//         } catch (uploadError) {
//           console.error('Upload error:', uploadError);
//         }
//       }
//     }

//     const property = new Property({
//       name, address, city, price: Number(price), description,
//       amenities: amenities ? amenities.split(',').map(a => a.trim()) : [],
//       photos, videos, owner: req.user._id, listingType, country
//     });

//     await property.save();
//     res.status(201).json(property);
//   } catch (error) {
//     res.status(500).json({ message: 'Server error', details: error.message });
//   }
// });

// // PUT /api/properties/:id
// router.put('/:id', protect, restrictTo('partner'), upload.array('files', 10), async (req, res) => {
//   const { name, address, city, price, description, amenities, listingType, country } = req.body;

//   try {
//     const property = await Property.findById(req.params.id);
//     if (!property) return res.status(404).json({ message: 'Property not found' });
//     if (property.owner.toString() !== req.user._id.toString()) {
//       return res.status(403).json({ message: 'Access denied' });
//     }

//     let photos = property.photos;
//     let videos = property.videos;

//     if (req.files && req.files.length > 0) {
//       configureCloudinary();
//       photos = [];
//       videos = [];

//       for (const file of req.files) {
//         const result = await cloudinary.uploader.upload(file.path, {
//           folder: 'student-rentals/properties',
//           resource_type: file.mimetype.startsWith('video/') ? 'video' : 'image',
//           upload_preset: 'student-rentals',
//         });

//         if (file.mimetype.startsWith('image/')) {
//           photos.push(result.secure_url);
//         } else if (file.mimetype.startsWith('video/')) {
//           videos.push(result.secure_url);
//         }

//         await unlink(file.path).catch(() => {});
//       }
//     }

//     const updatedProperty = await Property.findByIdAndUpdate(
//       req.params.id,
//       {
//         name: name || property.name,
//         address: address || property.address,
//         city: city || property.city,
//         price: price ? Number(price) : property.price,
//         description: description || property.description,
//         amenities: amenities ? amenities.split(',').map(a => a.trim()) : property.amenities,
//         photos, videos, listingType: listingType || property.listingType,
//         country: country || property.country
//       },
//       { new: true }
//     );

//     res.json(updatedProperty);
//   } catch (error) {
//     res.status(500).json({ message: 'Server error', details: error.message });
//   }
// });

// // DELETE /api/properties/:id
// router.delete('/:id', protect, restrictTo('partner', 'admin'), async (req, res) => {
//   try {
//     const property = await Property.findById(req.params.id);
//     if (!property) return res.status(404).json({ message: 'Property not found' });
//     if (property.owner.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
//       return res.status(403).json({ message: 'Access denied' });
//     }

//     configureCloudinary();
//     for (const url of [...property.photos, ...property.videos]) {
//       const publicId = url.split('/').slice(-2).join('/').split('.')[0];
//       const resourceType = url.includes('.mp4') || url.includes('.webm') ? 'video' : 'image';
//       await cloudinary.uploader.destroy(`student-rentals/properties/${publicId}`, { resource_type: resourceType }).catch(() => {});
//     }

//     await Property.findByIdAndDelete(req.params.id);
//     res.json({ message: 'Property deleted' });
//   } catch (error) {
//     res.status(500).json({ message: 'Server error', details: error.message });
//   }
// });


// export default router;


// // import express from 'express';
// // import Property from '../models/Property.js';
// // import { protect, restrictTo } from '../middleware/auth.js';
// // import { v2 as cloudinary } from 'cloudinary';
// // import { unlink } from 'fs/promises';
// // import multer from 'multer';

// // const router = express.Router();
// // const upload = multer({ dest: 'temp/' });

// // // Validate and configure Cloudinary
// // const configureCloudinary = () => {
// //   const requiredEnvVars = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
// //   const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);
// //   if (missingVars.length > 0) {
// //     throw new Error(`Missing Cloudinary environment variables: ${missingVars.join(', ')}`);
// //   }
// //   cloudinary.config({
// //     cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
// //     api_key: process.env.CLOUDINARY_API_KEY,
// //     api_secret: process.env.CLOUDINARY_API_SECRET,
// //   });
// //   console.log('Cloudinary configured for operation');
// // };

// // router.get('/', async (req, res) => {
// //   const { query, price, amenities, type, rental } = req.query;
// //   let filter = {};
// //   if (query) {
// //     filter = {
// //       $or: [
// //         { city: { $regex: query, $options: 'i' } },
// //         { name: { $regex: query, $options: 'i' } },
// //         { address: { $regex: query, $options: 'i' } },
// //       ],
// //     };
// //   }
// //   if (price) filter.price = { $lte: Number(price) };
// //   if (amenities) filter.amenities = { $all: amenities.split(',') };
// //   if (type || rental) filter.listingType = type || rental;

// //   try {
// //     const properties = await Property.find(filter).populate('owner', 'name email');
// //     console.log('Properties fetched:', properties.map(p => ({ id: p._id, owner: p.owner, listingType: p.listingType })));
// //     res.json(properties);
// //   } catch (error) {
// //     console.error('Get properties error:', error.message, error.stack);
// //     res.status(500).json({ message: 'Server error while fetching properties', details: error.message });
// //   }
// // });

// // router.get('/:id', async (req, res) => {
// //   try {
// //     const property = await Property.findById(req.params.id).populate('owner', 'name email');
// //     if (!property) return res.status(404).json({ message: 'Property not found' });
// //     res.json(property);
// //   } catch (error) {
// //     console.error('Get property error:', error.message, error.stack);
// //     res.status(500).json({ message: 'Server error while fetching property', details: error.message });
// //   }
// // });

// // router.post('/', protect, restrictTo('partner'), upload.array('photos', 5), async (req, res) => {
// //   const { name, address, city, price, description, amenities, listingType } = req.body;
// //   try {
// //     console.log('POST /api/properties received:', { 
// //       body: req.body, 
// //       files: req.files ? req.files.map(f => ({ path: f.path, mimetype: f.mimetype })) : 'No files' 
// //     });
// //     if (!name || !address || !city || !price || !description || !listingType) {
// //       console.error('Validation failed: Missing required fields', { name, address, city, price, description, listingType });
// //       return res.status(400).json({ message: 'Name, address, city, price, description, and listing type are required' });
// //     }
// //     if (!['rent', 'sale'].includes(listingType)) {
// //       console.error('Validation failed: Invalid listingType', listingType);
// //       return res.status(400).json({ message: 'Listing type must be rent or sale' });
// //     }

// //     let photos = [];
// //     if (req.files && req.files.length > 0) {
// //       console.log('Attempting to upload', req.files.length, 'files to Cloudinary');
// //       configureCloudinary(); // Re-configure Cloudinary before upload
// //       for (const file of req.files) {
// //         try {
// //           console.log('Uploading file:', file.path, 'MIME type:', file.mimetype);
// //           if (!file.mimetype.startsWith('image/')) {
// //             throw new Error(`Invalid file type for ${file.path}: Expected image, got ${file.mimetype}`);
// //           }
// //           const result = await cloudinary.uploader.upload(file.path, {
// //             folder: 'student-rentals/properties',
// //             resource_type: 'image',
// //             upload_preset: 'student-rentals',
// //           });
// //           photos.push(result.secure_url);
// //           console.log('Uploaded image to Cloudinary:', result.secure_url);
// //           await unlink(file.path).catch(err => console.error('Error deleting temp file:', file.path, err.message));
// //         } catch (uploadError) {
// //           console.error('Cloudinary upload error for file', file.path, ':', uploadError.message, uploadError.stack);
// //           throw new Error(`Failed to upload image to Cloudinary: ${uploadError.message}`);
// //         }
// //       }
// //     } else {
// //       console.log('No files uploaded, proceeding without photos');
// //     }

// //     const property = new Property({
// //       name,
// //       address,
// //       city,
// //       price: Number(price),
// //       description,
// //       amenities: amenities ? amenities.split(',').map(item => item.trim()) : [],
// //       photos,
// //       owner: req.user._id,
// //       listingType,
// //     });

// //     console.log('Saving property to MongoDB:', { name, address, city, price, listingType });
// //     await property.save();
// //     console.log('Property created:', { id: property._id, owner: property.owner, listingType });
// //     res.status(201).json(property);
// //   } catch (error) {
// //     console.error('Add property error:', error.message, error.stack);
// //     res.status(500).json({ message: 'Server error while adding property', details: error.message });
// //   }
// // });

// // router.put('/:id', protect, restrictTo('partner'), upload.array('photos', 5), async (req, res) => {
// //   const { name, address, city, price, description, amenities, listingType } = req.body;
// //   try {
// //     const property = await Property.findById(req.params.id);
// //     if (!property) return res.status(404).json({ message: 'Property not found' });
// //     if (property.owner.toString() !== req.user._id.toString()) {
// //       return res.status(403).json({ message: 'Access denied' });
// //     }

// //     if (!name || !address || !city || !price || !description || !listingType) {
// //       return res.status(400).json({ message: 'Name, address, city, price, description, and listing type are required' });
// //     }
// //     if (!['rent', 'sale'].includes(listingType)) {
// //       return res.status(400).json({ message: 'Listing type must be rent or sale' });
// //     }

// //     let photos = property.photos;
// //     if (req.files && req.files.length > 0) {
// //       configureCloudinary(); // Re-configure Cloudinary before upload
// //       photos = [];
// //       for (const file of req.files) {
// //         try {
// //           console.log('Uploading file:', file.path, 'MIME type:', file.mimetype);
// //           if (!file.mimetype.startsWith('image/')) {
// //             throw new Error(`Invalid file type for ${file.path}: Expected image, got ${file.mimetype}`);
// //           }
// //           const result = await cloudinary.uploader.upload(file.path, {
// //             folder: 'student-rentals/properties',
// //             resource_type: 'image',
// //             upload_preset: 'student-rentals',
// //           });
// //           photos.push(result.secure_url);
// //           console.log('Uploaded image to Cloudinary:', result.secure_url);
// //           await unlink(file.path).catch(err => console.error('Error deleting temp file:', file.path, err.message));
// //         } catch (uploadError) {
// //           console.error('Cloudinary upload error for file', file.path, ':', uploadError.message, uploadError.stack);
// //           throw new Error(`Failed to upload image to Cloudinary: ${uploadError.message}`);
// //         }
// //       }
// //     }

// //     const updateData = {
// //       name: name || property.name,
// //       address: address || property.address,
// //       city: city || property.city,
// //       price: price ? Number(price) : property.price,
// //       description: description || property.description,
// //       amenities: amenities ? amenities.split(',').map(item => item.trim()) : property.amenities,
// //       photos,
// //       listingType: listingType || property.listingType,
// //     };

// //     const updatedProperty = await Property.findByIdAndUpdate(req.params.id, updateData, { new: true });
// //     console.log('Property updated:', { id: updatedProperty._id, owner: updatedProperty.owner, listingType: updatedProperty.listingType });
// //     res.json(updatedProperty);
// //   } catch (error) {
// //     console.error('Update property error:', error.message, error.stack);
// //     res.status(500).json({ message: 'Server error while updating property', details: error.message });
// //   }
// // });

// // router.delete('/:id', protect, restrictTo('partner', 'admin'), async (req, res) => {
// //   try {
// //     const property = await Property.findById(req.params.id);
// //     if (!property) return res.status(404).json({ message: 'Property not found' });
// //     if (property.owner.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
// //       return res.status(403).json({ message: 'Access denied' });
// //     }

// //     if (property.photos && property.photos.length > 0) {
// //       configureCloudinary(); // Re-configure Cloudinary before delete
// //       for (const photo of property.photos) {
// //         try {
// //           const publicId = photo.split('/').slice(-2).join('/').split('.')[0];
// //           await cloudinary.uploader.destroy(`student-rentals/properties/${publicId}`, { resource_type: 'image' });
// //           console.log('Deleted image from Cloudinary:', publicId);
// //         } catch (cloudinaryError) {
// //           console.error('Cloudinary delete error:', cloudinaryError.message, cloudinaryError.stack);
// //           throw new Error(`Failed to delete image from Cloudinary: ${cloudinaryError.message}`);
// //         }
// //       }
// //     }

// //     await Property.findByIdAndDelete(req.params.id);
// //     console.log('Property deleted:', { id: req.params.id });
// //     res.json({ message: 'Property deleted' });
// //   } catch (error) {
// //     console.error('Delete property error:', error.message, error.stack);
// //     res.status(500).json({ message: 'Server error while deleting property', details: error.message });
// //   }
// // });

// // export default router;