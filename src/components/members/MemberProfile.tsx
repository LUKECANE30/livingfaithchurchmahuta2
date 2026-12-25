import React, { useState, useMemo } from 'react';
import { useChurch } from '../../context/ChurchContext';
import { useAuth } from '../../context/AuthContext';
import { getInitialsAvatar } from '../../lib/imageUtils';
import { exportMemberProfilePDF } from '../../lib/pdfExport';
import { ConfirmModal } from '../common/ConfirmModal';
import { AdministratorAccessSection } from '../admin/AdministratorAccessSection';
import {
  ArrowLeft,
  Edit2,
  Trash2,
  Printer,
  Download,
  Phone,
  Mail,
  MapPin,
  Calendar,
  Building,
  Shield,
  ShieldCheck,
  Crown,
  HeartHandshake,
  FileText,
  Cake,
  Share2,
  CheckCircle2,
  Sparkles,
  MessageSquare
} from 'lucide-react';

interface MemberProfileProps {
  memberId: string;
  onNavigate: (view: string, memberId?: string) => void;
}

export const MemberProfile: React.FC<MemberProfileProps> = ({
  memberId,
  onNavigate,
}) => {
  const { members, allMembers, settings, removeMember, assignMemberWSFUnit, allUnits } = useChurch();
  const { isSuperAdmin } = useAuth();

  const [showDeleteModal, setShowDeleteModal] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [isEditingWSF, setIsEditingWSF] = useState<boolean>(false);
  const [selectedWSF, setSelectedWSF] = useState<string>('');
  const [isSavingWSF, setIsSavingWSF] = useState<boolean>(false);

  const member = useMemo(() => {
    const target = (memberId || '').toUpperCase().trim();
    return (
      (allMembers || members).find(
        (m) =>
          (m.memberId && m.memberId.toUpperCase().trim() === target) ||
          (m.id && m.id.toUpperCase().trim() === target)
      ) || null
    );
  }, [memberId, allMembers, members]);

  const deptMemberCount = useMemo(() => {
    if (!member) return 0;
    const currentDept = (member.department || 'General Assembly').toLowerCase().trim();
    return members.filter((m) => (m.department || 'General Assembly').toLowerCase().trim() === currentDept).length;
  }, [member, members]);

  const unitMemberCount = useMemo(() => {
    if (!member || !member.unit) return 0;
    const currentUnit = member.unit.toLowerCase().trim();
    return members.filter((m) => (m.unit || '').toLowerCase().trim() === currentUnit).length;
  }, [member, members]);

  const handleSaveWSF = async () => {
    if (!member) return;
    setIsSavingWSF(true);
    try {
      await assignMemberWSFUnit(member.memberId, selectedWSF);
      setIsEditingWSF(false);
    } finally {
      setIsSavingWSF(false);
    }
  };

  if (!member) {
    return (
      <div className="bg-white rounded-2xl p-12 text-center border border-slate-200 shadow-sm space-y-4 max-w-lg mx-auto">
        <h3 className="text-lg font-bold text-slate-900">Member Not Found</h3>
        <p className="text-xs text-slate-500">
          The requested member record with ID <strong>{memberId}</strong> could not be located in the church database.
        </p>
        <button
          onClick={() => onNavigate('members')}
          className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
        >
          Return to Member Directory
        </button>
      </div>
    );
  }

  // Calculate age
  const calculateAge = (dobString?: string): number => {
    if (!dobString) return 0;
    const dob = new Date(dobString);
    if (isNaN(dob.getTime())) return 0;
    const today = new Date();
    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
      age--;
    }
    return Math.max(0, age);
  };

  const age = calculateAge(member.dateOfBirth);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPDF = () => {
    exportMemberProfilePDF(member, settings);
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      await removeMember(member.memberId);
      setShowDeleteModal(false);
      onNavigate('members');
    } finally {
      setIsDeleting(false);
    }
  };

  const whatsappLink = `https://wa.me/${member.phoneNumber.replace(/\D/g, '')}?text=Warm%20Christian%20greetings%20from%20${encodeURIComponent(
    settings.churchName
  )}!`;

  return (
    <div id="member-profile-page" className="max-w-4xl mx-auto space-y-6 animate-fade-in pb-20">
      {/* Top Bar Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <button
          onClick={() => onNavigate('members')}
          className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Member Directory</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {/* Print Profile */}
          <button
            id="profile-print-btn"
            onClick={handlePrint}
            className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold px-3 py-2 rounded-xl text-xs sm:text-sm flex items-center gap-1.5 shadow-xs transition-colors"
            title="Print Official Profile Sheet"
          >
            <Printer className="w-4 h-4 text-slate-500" />
            <span>Print Profile</span>
          </button>

          {/* Download PDF */}
          <button
            id="profile-download-pdf-btn"
            onClick={handleDownloadPDF}
            className="bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold px-3 py-2 rounded-xl text-xs sm:text-sm flex items-center gap-1.5 shadow-xs transition-colors"
            title="Download PDF Document"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>Download PDF</span>
          </button>

          {/* Edit Member */}
          <button
            id="profile-edit-btn"
            onClick={() => onNavigate('edit_member', member.memberId)}
            className="bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-bold px-3.5 py-2 rounded-xl text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-colors active:scale-95"
          >
            <Edit2 className="w-4 h-4" />
            <span>Edit Member</span>
          </button>

          {/* Delete / Archive Member */}
          <button
            id="profile-delete-btn"
            onClick={() => setShowDeleteModal(true)}
            className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold px-3 py-2 rounded-xl text-xs sm:text-sm flex items-center gap-1.5 transition-colors active:scale-95"
          >
            <Trash2 className="w-4 h-4" />
            <span>Archive / Delete</span>
          </button>
        </div>
      </div>

      {/* Main Profile Printable Card */}
      <div 
        id="printable-member-profile"
        className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
      >
        {/* Header Ribbon / Church Header */}
        <div className="bg-slate-50 text-slate-900 p-6 sm:p-8 border-b-4 border-red-600 relative">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
            {/* Photo Avatar */}
            <div className="relative shrink-0">
              {member.photoURL ? (
                <img
                  src={member.photoURL}
                  alt={member.fullName}
                  className="w-32 h-32 rounded-2xl object-cover border-4 border-white shadow-xl"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-32 h-32 rounded-2xl bg-red-100 border-4 border-white text-red-900 font-extrabold text-3xl flex items-center justify-center shadow-xl">
                  {getInitialsAvatar(member.fullName)}
                </div>
              )}
              <span
                className={`absolute bottom-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-bold shadow-md ${
                  member.membershipStatus === 'Active'
                    ? 'bg-red-600 text-white'
                    : 'bg-slate-600 text-white'
                }`}
              >
                {member.membershipStatus}
              </span>
            </div>

            {/* Title Details */}
            <div className="flex-1 text-center sm:text-left space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-50 text-red-700 text-xs font-mono font-extrabold tracking-wider border border-red-200">
                <span>MEMBER ID: {member.memberId}</span>
              </div>
              <h2 className="text-2xl sm:text-4xl font-black text-slate-950 tracking-tight">
                {member.fullName}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 flex flex-wrap items-center justify-center sm:justify-start gap-3">
                <span className="flex items-center gap-1 text-red-600 font-bold capitalize">
                  <Building className="w-3.5 h-3.5" />
                  {member.department || 'General Assembly'}
                </span>
                <span>•</span>
                {member.unit ? (
                  <span className="text-slate-800 font-semibold bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200">
                    WSF: {member.unit}
                  </span>
                ) : (
                  <span className="text-amber-800 font-semibold bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200 text-xs">
                    WSF: Unassigned
                  </span>
                )}
                <span>•</span>
                <span className="text-slate-700 font-bold">{member.gender}</span>
              </p>

              {/* Quick Communication Bar */}
              <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-2 print:hidden">
                <a
                  href={`tel:${member.phoneNumber}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-xs font-bold text-slate-800 border border-slate-200 transition-colors shadow-xs"
                >
                  <Phone className="w-3.5 h-3.5 text-red-600" />
                  <span>Call {member.phoneNumber}</span>
                </a>

                <a
                  href={whatsappLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-800 border border-emerald-200 transition-colors shadow-xs"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                  <span>WhatsApp</span>
                </a>

                {member.email && (
                  <a
                    href={`mailto:${member.email}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-xs font-bold text-slate-800 border border-slate-200 transition-colors shadow-xs"
                  >
                    <Mail className="w-3.5 h-3.5 text-red-600" />
                    <span>Send Email</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Profile Content Body */}
        <div className="p-6 sm:p-8 space-y-8">
          {/* 1. PERSONAL INFORMATION */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-red-600" />
              1. Personal Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-slate-50 p-5 rounded-2xl border border-slate-100">
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase">Full Legal Name</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">{member.fullName}</p>
              </div>

              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase">Date of Birth / Age</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-red-600" />
                  <span>{member.dateOfBirth || 'Not provided'}</span>
                  {age > 0 && <span className="text-xs text-slate-500 font-normal">({age} years old)</span>}
                </p>
              </div>

              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase">Gender</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">{member.gender}</p>
              </div>

              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase">Marital Status</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">{member.maritalStatus || 'Not Specified'}</p>
              </div>

              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase">Primary Phone</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">{member.phoneNumber}</p>
              </div>

              {member.email && (
                <div>
                  <p className="text-[11px] font-bold text-slate-400 uppercase">Email Address</p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5">{member.email}</p>
                </div>
              )}

              <div className="sm:col-span-2 lg:col-span-3">
                <p className="text-[11px] font-bold text-slate-400 uppercase">Residential Address</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{member.address || 'Address not recorded'}</span>
                </p>
              </div>
            </div>
          </div>

          {/* 2. CHURCH & MINISTRY FELLOWSHIP */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-red-600" />
              2. Ministry & Spiritual Journey
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-slate-50 p-5 rounded-2xl border border-slate-100">
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase">Department / Ministry</p>
                <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                  <p className="text-sm font-bold text-slate-900">{member.department || 'General Assembly'}</p>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                    {deptMemberCount} Member{deptMemberCount !== 1 ? 's' : ''}
                  </span>
                </div>
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold text-slate-400 uppercase">WSF Cell Fellowship (Unit)</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedWSF(member.unit || '');
                      setIsEditingWSF(!isEditingWSF);
                    }}
                    className="text-xs font-bold text-red-600 hover:text-red-700 underline print:hidden"
                  >
                    {isEditingWSF ? 'Cancel' : member.unit ? 'Change WSF' : 'Assign WSF Center'}
                  </button>
                </div>

                {isEditingWSF ? (
                  <div className="mt-1.5 flex items-center gap-2 print:hidden">
                    <select
                      value={selectedWSF}
                      onChange={(e) => setSelectedWSF(e.target.value)}
                      className="text-xs bg-white border border-slate-300 rounded-xl p-2 font-medium flex-1 focus:ring-2 focus:ring-red-600"
                    >
                      <option value="">-- Unassigned (None) --</option>
                      {allUnits.map((u) => (
                        <option key={u} value={u}>
                          {u} Center
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleSaveWSF}
                      disabled={isSavingWSF}
                      className="px-3 py-2 bg-red-600 text-white rounded-xl text-xs font-bold hover:bg-red-700 disabled:opacity-50 transition-colors shadow-xs"
                    >
                      {isSavingWSF ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                ) : (
                  <div className="mt-1">
                    {member.unit ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500" />
                          <span>{member.unit} Center</span>
                        </p>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          {unitMemberCount} Member{unitMemberCount !== 1 ? 's' : ''}
                        </span>
                      </div>
                    ) : (
                      <p className="text-xs font-bold text-amber-700 flex items-center gap-1.5 bg-amber-50/80 px-2.5 py-1.5 rounded-lg border border-amber-200">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        <span>Unassigned (Manual assignment required)</span>
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase">Membership Status</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-red-600" />
                  <span>{member.membershipStatus}</span>
                </p>
              </div>

              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase">Water Baptism Status</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-red-600" />
                  <span>{member.baptismStatus}</span>
                </p>
              </div>

              <div className="sm:col-span-2">
                <p className="text-[11px] font-bold text-slate-400 uppercase">Date Joined Congregation</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">{member.dateJoined || 'N/A'}</p>
              </div>

              <div className="sm:col-span-2">
                <p className="text-[11px] font-bold text-slate-400 uppercase">Record Registered By</p>
                <p className="text-sm font-medium text-slate-700 mt-0.5">
                  {member.registeredBy || member.createdBy || 'Church Administrator'} on {new Date(member.createdAt).toLocaleDateString()}
                  {member.updatedBy && member.updatedBy !== (member.registeredBy || member.createdBy) && (
                    <span className="text-slate-500"> · Last updated by {member.updatedBy}</span>
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* 3. EMERGENCY CONTACT */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-red-600" />
              3. Emergency Contact Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-5 rounded-2xl border border-slate-100">
              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase">Emergency Contact Name</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">
                  {member.emergencyContact || 'No emergency contact on file'}
                </p>
              </div>

              <div>
                <p className="text-[11px] font-bold text-slate-400 uppercase">Emergency Contact Phone</p>
                <p className="text-sm font-bold text-slate-900 mt-0.5">
                  {member.emergencyContactPhone || 'N/A'}
                </p>
              </div>
            </div>
          </div>

          {/* 4. PASTORAL NOTES */}
          {member.notes && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-red-600" />
                4. Pastoral & Administrative Remarks
              </h3>
              <div className="bg-red-50/30 border border-red-200/60 p-5 rounded-2xl text-slate-800 text-sm leading-relaxed">
                {member.notes}
              </div>
            </div>
          )}

          {/* 5. ADMINISTRATOR ACCESS & DATABASE ROLES */}
          {isSuperAdmin && (
            <div className="pt-6 border-t border-slate-200 print:hidden space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-red-600" />
                  5. Administrator Access & Role Configuration
                </h3>
                <span className="text-[11px] font-bold text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full">
                  Super Admin Management Privilege
                </span>
              </div>
              <AdministratorAccessSection
                currentMemberEmail={member.email}
                currentMemberName={member.fullName}
                currentMemberId={member.memberId}
                isMemberProfileView={true}
              />
            </div>
          )}
        </div>

        {/* Official Church Footer on Print */}
        <div className="p-6 bg-slate-50 border-t border-slate-200 text-center text-xs text-slate-500">
          <p className="font-semibold text-slate-700">{settings.churchName}</p>
          <p>{settings.address} | Tel: {settings.phoneNumber} | Email: {settings.email}</p>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={showDeleteModal}
        title="Archive Church Member Record"
        message={`Are you sure you want to archive/soft-delete ${member.fullName} (${member.memberId})? The member will be moved to the archive and can be restored at any time.`}
        confirmText="Archive Member"
        isDestructive={true}
        loading={isDeleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setShowDeleteModal(false)}
      />
    </div>
  );
};
