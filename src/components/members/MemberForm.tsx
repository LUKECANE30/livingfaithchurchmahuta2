import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useChurch } from '../../context/ChurchContext';
import { useAuth } from '../../context/AuthContext';
import { Member, Gender, MembershipStatus, BaptismStatus, MaritalStatus } from '../../types';
import { compressImage, formatFileSize, getInitialsAvatar } from '../../lib/imageUtils';
import { checkForDuplicates, uploadMemberPhoto, deleteMemberPhoto, getCachedMembers } from '../../services/memberService';
import { sanitizeErrorMessage } from '../../lib/errorSanitizer';
import {
  UserPlus,
  Edit2,
  Camera,
  Upload,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  ArrowLeft,
  Save,
  Phone,
  Mail,
  MapPin,
  Calendar,
  Building,
  Shield,
  HeartHandshake,
  FileText,
  Sparkles,
  RotateCcw,
  Clock,
  History
} from 'lucide-react';

interface MemberFormProps {
  memberIdToEdit?: string; // If provided, mode is 'edit'; else 'add'
  onNavigate: (view: string, memberId?: string) => void;
}

export const MemberForm: React.FC<MemberFormProps> = ({
  memberIdToEdit,
  onNavigate,
}) => {
  const { members, allMembers, settings, addNewMember, editMember, getNextId, showToast } = useChurch();
  const { adminProfile } = useAuth();
  const isEdit = !!memberIdToEdit;

  const existingMember = useMemo(() => {
    if (!isEdit || !memberIdToEdit) return null;
    const target = memberIdToEdit.toUpperCase().trim();
    return (
      (allMembers || members).find(
        (m) =>
          (m.memberId && m.memberId.toUpperCase().trim() === target) ||
          (m.id && m.id.toUpperCase().trim() === target)
      ) ||
      getCachedMembers().find(
        (m) =>
          (m.memberId && m.memberId.toUpperCase().trim() === target) ||
          (m.id && m.id.toUpperCase().trim() === target)
      ) ||
      null
    );
  }, [isEdit, memberIdToEdit, allMembers, members]);

  // Local storage draft key
  const DRAFT_KEY = isEdit && memberIdToEdit
    ? `lfc_member_form_draft_edit_${memberIdToEdit}`
    : 'lfc_member_form_draft_new';

  // Form State
  const [memberId, setMemberId] = useState<string>('');
  const [fullName, setFullName] = useState<string>('');
  const [phoneNumber, setPhoneNumber] = useState<string>('');
  const [dateOfBirth, setDateOfBirth] = useState<string>('');
  const [gender, setGender] = useState<Gender>('Male');
  const [email, setEmail] = useState<string>('');
  const [address, setAddress] = useState<string>('');
  const [department, setDepartment] = useState<string>('');
  const [unit, setUnit] = useState<string>('');
  const [membershipStatus, setMembershipStatus] = useState<MembershipStatus>('Active');
  const [baptismStatus, setBaptismStatus] = useState<BaptismStatus>('Baptized');
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatus>('Single');
  const [dateJoined, setDateJoined] = useState<string>(new Date().toISOString().split('T')[0]);
  const [emergencyContact, setEmergencyContact] = useState<string>('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Image Upload State
  const [photoPreview, setPhotoPreview] = useState<string>('');
  const [selectedImageBlob, setSelectedImageBlob] = useState<Blob | null>(null);
  const [imageSizeInfo, setImageSizeInfo] = useState<string>('');
  const [existingPhotoPath, setExistingPhotoPath] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Status & Errors
  const [loading, setLoading] = useState<boolean>(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [duplicateWarning, setDuplicateWarning] = useState<Member | null>(null);

  // Auto-Save Draft State
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [draftRestored, setDraftRestored] = useState<boolean>(false);
  const [isInitialLoadDone, setIsInitialLoadDone] = useState<boolean>(false);
  const isInitializedRef = useRef<string | null>(null);

  // Initialize or Load Form (with Local Storage Draft Auto-Recovery)
  useEffect(() => {
    const currentKey = isEdit ? (memberIdToEdit || 'edit') : 'new';
    if (isInitializedRef.current === currentKey && isInitialLoadDone) {
      return;
    }

    if (isEdit && !existingMember) {
      // Waiting for member record to resolve
      return;
    }

    let initialMemberId = '';
    let initialFullName = '';
    let initialPhone = '';
    let initialDob = '';
    let initialGender: Gender = 'Male';
    let initialEmail = '';
    let initialAddress = '';
    let initialDept = settings.departments[0] || '';
    let initialUnit = '';
    let initialMembership: MembershipStatus = 'Active';
    let initialBaptism: BaptismStatus = 'Baptized';
    let initialMarital: MaritalStatus = 'Single';
    let initialDateJoined = new Date().toISOString().split('T')[0];
    let initialEmergency = '';
    let initialEmergencyPhone = '';
    let initialNotes = '';
    let initialPhotoURL = '';
    let initialPhotoPath = '';

    if (isEdit && existingMember) {
      initialMemberId = existingMember.memberId;
      initialFullName = existingMember.fullName || '';
      initialPhone = existingMember.phoneNumber || '';
      initialDob = existingMember.dateOfBirth || '';
      initialGender = existingMember.gender || 'Male';
      initialEmail = existingMember.email || '';
      initialAddress = existingMember.address || '';
      initialDept = existingMember.department || settings.departments[0] || '';
      initialUnit = existingMember.unit || '';
      initialMembership = existingMember.membershipStatus || 'Active';
      initialBaptism = existingMember.baptismStatus || 'Baptized';
      initialMarital = existingMember.maritalStatus || 'Single';
      initialDateJoined = existingMember.dateJoined || '';
      initialEmergency = existingMember.emergencyContact || '';
      initialEmergencyPhone = existingMember.emergencyContactPhone || '';
      initialNotes = existingMember.notes || '';
      initialPhotoURL = existingMember.photoURL || '';
      initialPhotoPath = existingMember.photoPath || '';
    } else if (!isEdit) {
      getNextId().then((id) => {
        setMemberId((prev) => prev || id);
      });
    }

    // Check for saved draft in localStorage
    try {
      const savedRaw = localStorage.getItem(DRAFT_KEY);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw);
        const hasDraftContent = !!(
          parsed.fullName ||
          parsed.phoneNumber ||
          parsed.email ||
          parsed.address ||
          parsed.notes ||
          parsed.dateOfBirth ||
          parsed.emergencyContact
        );

        if (hasDraftContent) {
          if (parsed.memberId) initialMemberId = parsed.memberId;
          if (parsed.fullName !== undefined) initialFullName = parsed.fullName;
          if (parsed.phoneNumber !== undefined) initialPhone = parsed.phoneNumber;
          if (parsed.dateOfBirth !== undefined) initialDob = parsed.dateOfBirth;
          if (parsed.gender !== undefined) initialGender = parsed.gender;
          if (parsed.email !== undefined) initialEmail = parsed.email;
          if (parsed.address !== undefined) initialAddress = parsed.address;
          if (parsed.department !== undefined) initialDept = parsed.department;
          if (parsed.unit !== undefined) initialUnit = parsed.unit;
          if (parsed.membershipStatus !== undefined) initialMembership = parsed.membershipStatus;
          if (parsed.baptismStatus !== undefined) initialBaptism = parsed.baptismStatus;
          if (parsed.maritalStatus !== undefined) initialMarital = parsed.maritalStatus;
          if (parsed.dateJoined !== undefined) initialDateJoined = parsed.dateJoined;
          if (parsed.emergencyContact !== undefined) initialEmergency = parsed.emergencyContact;
          if (parsed.emergencyContactPhone !== undefined) initialEmergencyPhone = parsed.emergencyContactPhone;
          if (parsed.notes !== undefined) initialNotes = parsed.notes;
          if (parsed.photoPreview) initialPhotoURL = parsed.photoPreview;

          setDraftRestored(true);
          const savedTimeStr = parsed.savedAt
            ? new Date(parsed.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
            : 'earlier';
          setDraftSavedAt(savedTimeStr);
        }
      }
    } catch (e) {
      console.warn('Error reading local draft:', e);
    }

    setMemberId(initialMemberId);
    setFullName(initialFullName);
    setPhoneNumber(initialPhone);
    setDateOfBirth(initialDob);
    setGender(initialGender);
    setEmail(initialEmail);
    setAddress(initialAddress);
    setDepartment(initialDept);
    setUnit(initialUnit);
    setMembershipStatus(initialMembership);
    setBaptismStatus(initialBaptism);
    setMaritalStatus(initialMarital);
    setDateJoined(initialDateJoined);
    setEmergencyContact(initialEmergency);
    setEmergencyContactPhone(initialEmergencyPhone);
    setNotes(initialNotes);
    setPhotoPreview(initialPhotoURL);
    setExistingPhotoPath(initialPhotoPath);

    isInitializedRef.current = currentKey;
    setIsInitialLoadDone(true);
  }, [isEdit, memberIdToEdit, existingMember, settings.departments, DRAFT_KEY, isInitialLoadDone, getNextId]);

  // Automatic Local Storage Auto-Save Effect (Debounced)
  useEffect(() => {
    if (!isInitialLoadDone) return;

    const hasAnyContent = !!(
      fullName.trim() ||
      phoneNumber.trim() ||
      email.trim() ||
      address.trim() ||
      dateOfBirth ||
      notes.trim() ||
      emergencyContact.trim() ||
      emergencyContactPhone.trim()
    );

    if (!hasAnyContent) {
      localStorage.removeItem(DRAFT_KEY);
      setDraftSavedAt(null);
      return;
    }

    const timer = setTimeout(() => {
      try {
        const now = new Date();
        const draftObj = {
          memberId,
          fullName,
          phoneNumber,
          dateOfBirth,
          gender,
          email,
          address,
          department,
          unit,
          membershipStatus,
          baptismStatus,
          maritalStatus,
          dateJoined,
          emergencyContact,
          emergencyContactPhone,
          notes,
          photoPreview: photoPreview && photoPreview.length < 1500000 ? photoPreview : '',
          savedAt: now.toISOString()
        };
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draftObj));
        setDraftSavedAt(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      } catch (err) {
        console.warn('Draft auto-save error:', err);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [
    isInitialLoadDone,
    DRAFT_KEY,
    memberId,
    fullName,
    phoneNumber,
    dateOfBirth,
    gender,
    email,
    address,
    department,
    unit,
    membershipStatus,
    baptismStatus,
    maritalStatus,
    dateJoined,
    emergencyContact,
    emergencyContactPhone,
    notes,
    photoPreview
  ]);

  // Discard Draft and Reset
  const handleDiscardDraft = () => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Ignore
    }
    setDraftRestored(false);
    setDraftSavedAt(null);

    if (isEdit && existingMember) {
      setMemberId(existingMember.memberId);
      setFullName(existingMember.fullName || '');
      setPhoneNumber(existingMember.phoneNumber || '');
      setDateOfBirth(existingMember.dateOfBirth || '');
      setGender(existingMember.gender || 'Male');
      setEmail(existingMember.email || '');
      setAddress(existingMember.address || '');
      setDepartment(existingMember.department || settings.departments[0] || '');
      setUnit(existingMember.unit || '');
      setMembershipStatus(existingMember.membershipStatus || 'Active');
      setBaptismStatus(existingMember.baptismStatus || 'Baptized');
      setMaritalStatus(existingMember.maritalStatus || 'Single');
      setDateJoined(existingMember.dateJoined || '');
      setEmergencyContact(existingMember.emergencyContact || '');
      setEmergencyContactPhone(existingMember.emergencyContactPhone || '');
      setNotes(existingMember.notes || '');
      setPhotoPreview(existingMember.photoURL || '');
      setExistingPhotoPath(existingMember.photoPath || '');
      setSelectedImageBlob(null);
    } else {
      setFullName('');
      setPhoneNumber('');
      setDateOfBirth('');
      setGender('Male');
      setEmail('');
      setAddress('');
      if (settings.departments.length > 0) setDepartment(settings.departments[0]);
      setUnit('');
      setMembershipStatus('Active');
      setBaptismStatus('Baptized');
      setMaritalStatus('Single');
      setDateJoined(new Date().toISOString().split('T')[0]);
      setEmergencyContact('');
      setEmergencyContactPhone('');
      setNotes('');
      setPhotoPreview('');
      setSelectedImageBlob(null);
      setImageSizeInfo('');
      getNextId().then((id) => setMemberId(id));
    }
    showToast('info', 'Local unsaved draft discarded.');
  };

  // Real-time Duplicate Detection
  useEffect(() => {
    if (!fullName && !phoneNumber) {
      setDuplicateWarning(null);
      return;
    }
    const check = checkForDuplicates(fullName, phoneNumber, email, isEdit ? memberIdToEdit : undefined);
    if (check.hasDuplicate && check.matches.length > 0) {
      setDuplicateWarning(check.matches[0]);
    } else {
      setDuplicateWarning(null);
    }
  }, [fullName, phoneNumber, email, isEdit, memberIdToEdit]);

  // Handle Photo selection & compression
  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setLoading(true);
      const processed = await compressImage(file, 600, 600, 0.85);
      setSelectedImageBlob(processed.blob);
      setPhotoPreview(processed.dataUrl);
      setImageSizeInfo(
        `Original: ${formatFileSize(processed.originalSize)} ➔ Compressed: ${formatFileSize(
          processed.compressedSize
        )}`
      );
      setErrors((prev) => ({ ...prev, photo: '' }));
    } catch (err: unknown) {
      const msg = sanitizeErrorMessage(err, 'Photo processing failed. Please select a valid image.');
      setErrors((prev) => ({ ...prev, photo: msg }));
    } finally {
      setLoading(false);
    }
  };

  const handleRemovePhoto = () => {
    setPhotoPreview('');
    setSelectedImageBlob(null);
    setImageSizeInfo('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Validation
  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!fullName.trim()) {
      newErrors.fullName = 'Full Name is required.';
    } else if (fullName.trim().length < 3) {
      newErrors.fullName = 'Full Name should be at least 3 characters.';
    }

    if (!phoneNumber.trim()) {
      newErrors.phoneNumber = 'Phone Number is required.';
    } else if (phoneNumber.replace(/\D/g, '').length < 8) {
      newErrors.phoneNumber = 'Please enter a valid phone number.';
    }

    if (!dateOfBirth) {
      newErrors.dateOfBirth = 'Date of Birth is required.';
    } else {
      const dob = new Date(dateOfBirth);
      if (isNaN(dob.getTime()) || dob > new Date()) {
        newErrors.dateOfBirth = 'Please select a valid past date of birth.';
      }
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      newErrors.email = 'Please enter a valid email format (e.g. name@domain.com).';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) {
      showToast('error', 'Please fill in all required fields accurately.');
      return;
    }

    setLoading(true);
    try {
      let finalPhotoURL = photoPreview;
      let finalPhotoPath = existingPhotoPath;

      let finalMemberId = memberId.trim();
      if (!finalMemberId) {
        if (isEdit && memberIdToEdit) {
          finalMemberId = memberIdToEdit.trim();
        } else {
          finalMemberId = await getNextId();
        }
        setMemberId(finalMemberId);
      }

      // If user chose a new photo file, upload to Storage (with fast timeout fallback)
      if (selectedImageBlob) {
        try {
          const uploadResult = await uploadMemberPhoto(finalMemberId, selectedImageBlob);
          finalPhotoURL = uploadResult.photoURL;
          finalPhotoPath = uploadResult.photoPath;
        } catch (uploadErr) {
          console.warn("Photo upload note:", uploadErr);
        }
      } else if (!photoPreview && existingPhotoPath) {
        // Photo was cleared
        await deleteMemberPhoto(existingPhotoPath);
        finalPhotoURL = '';
        finalPhotoPath = '';
      }

      const memberPayload = {
        memberId: finalMemberId,
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim(),
        dateOfBirth,
        gender,
        email: email.trim(),
        address: address.trim(),
        department: department.trim(),
        unit: unit.trim(),
        membershipStatus,
        baptismStatus,
        maritalStatus,
        dateJoined: dateJoined || new Date().toISOString().split('T')[0],
        emergencyContact: emergencyContact.trim(),
        emergencyContactPhone: emergencyContactPhone.trim(),
        notes: notes.trim(),
        photoURL: finalPhotoURL || '',
        photoPath: finalPhotoPath || '',
      };

      if (isEdit) {
        const targetId = (existingMember?.memberId || memberIdToEdit || finalMemberId).trim();
        await editMember(targetId, memberPayload);
        try {
          localStorage.removeItem(DRAFT_KEY);
        } catch {
          // ignore
        }
        onNavigate('profile', targetId);
      } else {
        const created = await addNewMember(memberPayload);
        try {
          localStorage.removeItem(DRAFT_KEY);
        } catch {
          // ignore
        }
        onNavigate('profile', created.memberId);
      }
    } catch (err: unknown) {
      console.error("Save error:", err);
      const msg = sanitizeErrorMessage(err, 'Failed to save member profile.');
      showToast('error', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div id="member-form-container" className="max-w-4xl mx-auto space-y-6 animate-fade-in pb-20">
      {/* Top Header Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <button
          onClick={() => onNavigate(isEdit ? 'profile' : 'members', isEdit ? memberIdToEdit : undefined)}
          className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 transition-colors self-start"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to {isEdit ? 'Profile' : 'Directory'}</span>
        </button>

        <div className="flex items-center gap-3 self-end sm:self-auto">
          {draftSavedAt && (
            <div className="flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg font-medium animate-fade-in shadow-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Auto-saved locally ({draftSavedAt})</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 font-medium">Record ID:</span>
            <span className="font-mono text-xs font-bold text-red-700 bg-red-50 px-2.5 py-1 rounded-lg border border-red-200">
              {memberId || 'Generating...'}
            </span>
          </div>
        </div>
      </div>

      {/* Draft Restored Banner */}
      {draftRestored && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs animate-fade-in">
          <div className="flex items-center gap-3">
            <History className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <p className="text-xs font-bold text-amber-900">
                Unsaved Draft Automatically Recovered
              </p>
              <p className="text-[11px] text-amber-800">
                Your previously entered form data was restored from browser storage (saved at {draftSavedAt || 'recent session'}).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDiscardDraft}
            className="px-3 py-1.5 rounded-xl bg-white hover:bg-amber-100 text-amber-900 text-xs font-bold border border-amber-300 transition-colors flex items-center gap-1.5 self-start sm:self-auto shrink-0 shadow-xs"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-700" />
            <span>Discard Draft</span>
          </button>
        </div>
      )}

      {/* Main Form Card */}
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Form Title Banner */}
        <div className="bg-white text-slate-900 p-6 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center font-bold shadow-md shadow-red-600/30">
              {isEdit ? <Edit2 className="w-5 h-5" /> : <UserPlus className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-slate-950">
                {isEdit ? `Edit Member Profile: ${fullName || memberId}` : 'Register New Church Member'}
              </h2>
              <p className="text-xs text-slate-500">
                {isEdit
                  ? 'Update member information, photograph or department assignments.'
                  : 'Enter church member details. All information is securely stored in Firebase.'}
              </p>
            </div>
          </div>
        </div>

        {/* Duplicate Warning Alert */}
        {duplicateWarning && (
          <div className="p-4 bg-red-50 border-b border-red-200 text-red-900 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="flex-1 text-xs">
              <p className="font-bold">Possible Duplicate Member Detected!</p>
              <p className="mt-0.5 text-red-800">
                A member named <strong>{duplicateWarning.fullName}</strong> ({duplicateWarning.memberId}) with phone{' '}
                <strong>{duplicateWarning.phoneNumber}</strong> already exists in the church directory.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('profile', duplicateWarning.memberId)}
                className="mt-2 text-xs font-bold text-red-950 underline hover:text-red-700"
              >
                View existing profile &rarr;
              </button>
            </div>
          </div>
        )}

        <div className="p-6 sm:p-8 space-y-8">
          {/* 1. PHOTO UPLOAD SECTION */}
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900 flex items-center gap-2 mb-4">
              <Camera className="w-4 h-4 text-red-600" />
              <span>1. Profile Photograph (Required / Compressed)</span>
            </h3>

            <div className="flex flex-col sm:flex-row items-center gap-6 bg-slate-50 p-5 rounded-2xl border border-slate-200">
              {/* Photo Box */}
              <div className="relative group shrink-0">
                {photoPreview ? (
                  <img
                    src={photoPreview}
                    alt="Preview"
                    className="w-28 h-28 rounded-2xl object-cover border-2 border-red-600 shadow-md"
                  />
                ) : (
                  <div className="w-28 h-28 rounded-2xl bg-slate-200 border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400">
                    <Camera className="w-8 h-8 mb-1" />
                    <span className="text-[10px] font-bold">NO PHOTO</span>
                  </div>
                )}

                {photoPreview && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    className="absolute -top-2 -right-2 p-1.5 rounded-full bg-rose-600 text-white shadow-md hover:bg-rose-700 transition-colors"
                    title="Remove Photo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Upload Controls */}
              <div className="flex-1 space-y-2 text-center sm:text-left">
                <div>
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handlePhotoSelect}
                    accept="image/jpeg,image/jpg,image/png,image/webp"
                    className="hidden"
                    id="member-photo-file-input"
                  />
                  <label
                    htmlFor="member-photo-file-input"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 shadow-xs cursor-pointer transition-colors"
                  >
                    <Upload className="w-4 h-4 text-red-600" />
                    <span>{photoPreview ? 'Replace Photo' : 'Upload Member Photo'}</span>
                  </label>
                </div>

                <p className="text-xs text-slate-500">
                  Accepts JPG, JPEG, PNG, WebP. Automatically resized & compressed for fast low-bandwidth loading in Firebase Storage.
                </p>

                {imageSizeInfo && (
                  <p className="text-[11px] font-mono text-emerald-600 font-semibold">
                    {imageSizeInfo}
                  </p>
                )}

                {errors.photo && (
                  <p className="text-xs text-rose-600 font-medium">{errors.photo}</p>
                )}
              </div>
            </div>
          </div>

          {/* 2. PERSONAL INFORMATION */}
          <div className="space-y-4 pt-4 border-t border-slate-200">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-red-600" />
              <span>2. Personal Details (Required)</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Full Name */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  id="member-form-fullname"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Emmanuel Chukwuemeka Okafor"
                  className={`w-full text-sm rounded-xl p-2.5 border ${
                    errors.fullName ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300 bg-slate-50/50'
                  } focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium`}
                />
                {errors.fullName && <p className="text-xs text-rose-500 mt-1">{errors.fullName}</p>}
              </div>

              {/* Gender */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Gender <span className="text-rose-500">*</span>
                </label>
                <select
                  id="member-form-gender"
                  value={gender}
                  onChange={(e) => setGender(e.target.value as Gender)}
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              {/* Date of Birth */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Date of Birth <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  id="member-form-dob"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  max={new Date().toISOString().split('T')[0]}
                  className={`w-full text-sm rounded-xl p-2.5 border ${
                    errors.dateOfBirth ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300 bg-slate-50/50'
                  } focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium`}
                />
                {errors.dateOfBirth && <p className="text-xs text-rose-500 mt-1">{errors.dateOfBirth}</p>}
              </div>

              {/* Marital Status */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Marital Status
                </label>
                <select
                  id="member-form-marital"
                  value={maritalStatus}
                  onChange={(e) => setMaritalStatus(e.target.value as MaritalStatus)}
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
                >
                  <option value="Single">Single</option>
                  <option value="Married">Married</option>
                  <option value="Widowed">Widowed</option>
                  <option value="Divorced">Divorced</option>
                </select>
              </div>
            </div>
          </div>

          {/* 3. CONTACT & LOCATION */}
          <div className="space-y-4 pt-4 border-t border-slate-200">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900 flex items-center gap-2">
              <Phone className="w-4 h-4 text-red-600" />
              <span>3. Contact & Residential Details</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Phone Number */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Phone Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="tel"
                  id="member-form-phone"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="e.g. 0803 123 4567"
                  className={`w-full text-sm rounded-xl p-2.5 border ${
                    errors.phoneNumber ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300 bg-slate-50/50'
                  } focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium`}
                />
                {errors.phoneNumber && <p className="text-xs text-rose-500 mt-1">{errors.phoneNumber}</p>}
              </div>

              {/* Residential Address */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Residential Address
                </label>
                <input
                  type="text"
                  id="member-form-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g. 14 Mahuta Road, Kaduna"
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
                />
              </div>
            </div>
          </div>

          {/* 4. CHURCH MINISTRY & SPIRITUAL */}
          <div className="space-y-4 pt-4 border-t border-slate-200">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900 flex items-center gap-2">
              <Building className="w-4 h-4 text-red-600" />
              <span>4. Church Ministry, Unit & Fellowship</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Department */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Department / Ministry
                </label>
                <select
                  id="member-form-department"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
                >
                  <option value="">-- Select Department --</option>
                  {settings.departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              {/* WSF Cell Fellowship */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700">
                    WSF Cell Fellowship (Winners Satellite Fellowship)
                  </label>
                  <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                    Manual Assignment
                  </span>
                </div>
                <select
                  id="member-form-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
                >
                  <option value="">-- Unassigned (Select WSF Center Manually) --</option>
                  {settings.units.map((u) => (
                    <option key={u} value={u}>
                      {u} Center
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  WSF is assigned manually by the member or Super Admin based on member residential location.
                </p>
              </div>

              {/* Membership Status */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Membership Status
                </label>
                <select
                  id="member-form-membership-status"
                  value={membershipStatus}
                  onChange={(e) => setMembershipStatus(e.target.value as MembershipStatus)}
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                  <option value="Probation">Probation</option>
                  <option value="Transferred">Transferred</option>
                </select>
              </div>

              {/* Baptism Status */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Baptism Status
                </label>
                <select
                  id="member-form-baptism-status"
                  value={baptismStatus}
                  onChange={(e) => setBaptismStatus(e.target.value as BaptismStatus)}
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
                >
                  <option value="Baptized">Baptized</option>
                  <option value="Not Baptized">Not Baptized</option>
                  <option value="In Progress">In Progress</option>
                </select>
              </div>

              {/* Date Joined */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Date Joined Church
                </label>
                <input
                  type="date"
                  id="member-form-date-joined"
                  value={dateJoined}
                  onChange={(e) => setDateJoined(e.target.value)}
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
                />
              </div>
            </div>
          </div>

          {/* 5. EMERGENCY CONTACT */}
          <div className="space-y-4 pt-4 border-t border-slate-200">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900 flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-red-600" />
              <span>5. Emergency Contact</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Emergency Contact Name
                </label>
                <input
                  type="text"
                  id="member-form-emergency-name"
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  placeholder="e.g. Spouse, Parent or Sibling"
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Emergency Contact Phone
                </label>
                <input
                  type="tel"
                  id="member-form-emergency-phone"
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                  placeholder="e.g. 0802 345 6789"
                  className="w-full text-sm rounded-xl p-2.5 border border-slate-300 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600 font-medium"
                />
              </div>
            </div>
          </div>

          {/* Form Actions Footer */}
          <div className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => onNavigate(isEdit ? 'profile' : 'members', isEdit ? memberIdToEdit : undefined)}
                className="flex-1 sm:flex-none px-5 py-3 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors text-center"
              >
                Cancel
              </button>

              {(draftSavedAt || draftRestored) && (
                <button
                  type="button"
                  onClick={handleDiscardDraft}
                  className="flex-1 sm:flex-none px-4 py-3 rounded-xl border border-amber-300 bg-amber-50/70 hover:bg-amber-100 text-amber-900 text-sm font-bold transition-colors flex items-center justify-center gap-1.5"
                  title="Clear locally auto-saved draft"
                >
                  <RotateCcw className="w-4 h-4 text-amber-700" />
                  <span>Discard Draft</span>
                </button>
              )}
            </div>

            <button
              type="submit"
              id="member-form-save-btn"
              disabled={loading}
              className="w-full sm:w-auto px-8 py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white text-sm font-bold shadow-md hover:shadow-lg shadow-red-600/20 transition-all flex items-center justify-center gap-2 active:scale-95 disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
            >
              {loading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>{isEdit ? 'Updating Profile...' : 'Saving Member...'}</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>{isEdit ? 'Update Member Profile' : 'Save & Register Member'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
