import User from './user.model.js';

export const findAll = (filter, { skip, limit }) =>
  User.find(filter).select('-password -refreshToken').skip(skip).limit(limit).sort({ createdAt: -1 });

export const count = (filter) => User.countDocuments(filter);

export const findById = (id) => User.findById(id).select('-password -refreshToken');

export const findByIdWithPassword = (id) => User.findById(id).select('+password');

export const findByIdWithAvatarMeta = (id) =>
  User.findById(id).select('-password -refreshToken +avatarPublicId');

export const findByIdWithSignatureMeta = (id) =>
  User.findById(id).select('-password -refreshToken +signatureImagePublicId +initialSignatureImagePublicId');

export const findByIdWithGoogleMeta = (id) =>
  User.findById(id).select('-password -refreshToken +googleSub');

export const create = (data) => User.create(data);

export const update = (id, data) =>
  User.findByIdAndUpdate(id, data, { new: true, runValidators: true }).select('-password -refreshToken');

export const updateMe = (id, data) =>
  User.findByIdAndUpdate(id, data, { new: true, runValidators: true }).select('-password -refreshToken');

export const unlinkGoogleMeta = (id) =>
  User.findByIdAndUpdate(
    id,
    {
      $unset: { googleSub: 1 },
      $set: {
        googleEmail: null,
        googlePicture: '',
        googleLinkedAt: null,
      },
    },
    { new: true, runValidators: true },
  ).select('-password -refreshToken');

export const findByEmailExcludingId = (email, excludeId) =>
  User.findOne({
    email: String(email || '').trim().toLowerCase(),
    _id: { $ne: excludeId },
  }).select('_id email');

export const countOtherActiveAdmins = (excludeId) =>
  User.countDocuments({
    role: 'admin',
    isActive: true,
    _id: { $ne: excludeId },
  });

export const remove = (id) =>
  User.findByIdAndUpdate(
    id,
    { isActive: false, refreshToken: null, rememberSession: false },
    { new: true },
  );

export const hardDelete = (id) => User.findByIdAndDelete(id).select('-password -refreshToken');
