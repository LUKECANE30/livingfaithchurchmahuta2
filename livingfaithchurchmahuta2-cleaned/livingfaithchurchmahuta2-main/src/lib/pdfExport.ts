import { jsPDF } from 'jspdf';
import { Member, ChurchSettings } from '../types';

export const exportMemberProfilePDF = (member: Member, settings: ChurchSettings): void => {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 20;

  // Header Banner
  doc.setFillColor(15, 23, 42); // Navy slate
  doc.rect(0, 0, pageWidth, 40, 'F');

  // Gold accent bar
  doc.setFillColor(217, 119, 6); // Amber gold
  doc.rect(0, 40, pageWidth, 3, 'F');

  // Church Name & Header Text
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(settings.churchName.toUpperCase(), margin, 18);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text('OFFICIAL CHURCH MEMBERSHIP RECORD', margin, 26);
  doc.setFontSize(8);
  doc.text(`${settings.address} | Tel: ${settings.phoneNumber}`, margin, 33);

  // Document Title & ID
  let currentY = 55;

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text(member.fullName, margin, currentY);

  doc.setFontSize(12);
  doc.setTextColor(217, 119, 6);
  doc.text(`MEMBER ID: ${member.memberId}`, pageWidth - margin - 50, currentY);

  currentY += 8;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.5);
  doc.line(margin, currentY, pageWidth - margin, currentY);

  currentY += 12;

  // Section 1: Basic Information
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, currentY, pageWidth - (margin * 2), 52, 2, 2, 'F');
  
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('1. PERSONAL INFORMATION', margin + 5, currentY + 8);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);

  const col1 = margin + 5;
  const col2 = margin + 85;

  let rowY = currentY + 18;
  doc.text(`Full Name:`, col1, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(member.fullName, col1 + 30, rowY);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Date of Birth:`, col2, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(member.dateOfBirth || 'N/A', col2 + 30, rowY);

  rowY += 10;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Gender:`, col1, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(member.gender || 'N/A', col1 + 30, rowY);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Marital Status:`, col2, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(member.maritalStatus || 'Not Specified', col2 + 30, rowY);

  rowY += 10;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Phone Number:`, col1, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(member.phoneNumber, col1 + 30, rowY);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Email:`, col2, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(member.email || 'N/A', col2 + 30, rowY);

  currentY += 60;

  // Section 2: Church Fellowship & Ministry
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, currentY, pageWidth - (margin * 2), 44, 2, 2, 'F');

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('2. MINISTRY & FELLOWSHIP DETAILS', margin + 5, currentY + 8);

  rowY = currentY + 18;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Department:`, col1, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(member.department || 'General Assembly', col1 + 30, rowY);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Unit / Cell:`, col2, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(member.unit || 'Main Sanctuary', col2 + 30, rowY);

  rowY += 10;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Membership:`, col1, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(member.membershipStatus, col1 + 30, rowY);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Baptism Status:`, col2, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(member.baptismStatus, col2 + 30, rowY);

  rowY += 10;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Date Joined:`, col1, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(member.dateJoined || 'N/A', col1 + 30, rowY);

  currentY += 52;

  // Section 3: Residential & Emergency Contact
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, currentY, pageWidth - (margin * 2), 36, 2, 2, 'F');

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('3. ADDRESS & EMERGENCY CONTACT', margin + 5, currentY + 8);

  rowY = currentY + 18;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Address:`, col1, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(member.address || 'N/A', col1 + 30, rowY);

  rowY += 10;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Emergency Name:`, col1, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(member.emergencyContact || 'N/A', col1 + 30, rowY);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(`Emergency Phone:`, col2, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(member.emergencyContactPhone || 'N/A', col2 + 30, rowY);

  currentY += 44;

  // Section 4: Notes
  if (member.notes) {
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, currentY, pageWidth - (margin * 2), 24, 2, 2, 'F');

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('Administrative / Pastoral Notes', margin + 5, currentY + 7);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(member.notes.substring(0, 180), margin + 5, currentY + 15);
    currentY += 30;
  }

  // Footer / Verification Stamp
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  const now = new Date().toLocaleDateString('en-US', { dateStyle: 'long' });
  doc.text(`Generated on: ${now} | Confidential Church Administration Document`, margin, 280);
  doc.text(`Page 1 of 1`, pageWidth - margin - 20, 280);

  doc.save(`${member.memberId}_${member.fullName.replace(/\s+/g, '_')}_profile.pdf`);
};

export const exportMembersListPDF = (
  members: Member[],
  settings: ChurchSettings,
  title = 'Official Church Membership Roster'
): void => {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;

  // Header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');

  doc.setFillColor(217, 119, 6);
  doc.rect(0, 28, pageWidth, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(settings.churchName.toUpperCase(), margin, 12);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`${title} (Total: ${members.length} Members)`, margin, 20);

  // Table header
  let y = 38;
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y - 4, pageWidth - margin * 2, 7, 'F');

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');

  const c1 = margin + 2;
  const c2 = c1 + 24;
  const c3 = c2 + 55;
  const c4 = c3 + 30;
  const c5 = c4 + 20;
  const c6 = c5 + 40;
  const c7 = c6 + 35;
  const c8 = c7 + 25;

  doc.text('MEMBER ID', c1, y);
  doc.text('FULL NAME', c2, y);
  doc.text('PHONE', c3, y);
  doc.text('GENDER', c4, y);
  doc.text('DOB', c5, y);
  doc.text('DEPARTMENT', c6, y);
  doc.text('UNIT', c7, y);
  doc.text('STATUS', c8, y);

  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);

  members.forEach((m, idx) => {
    if (y > 190) {
      doc.addPage();
      y = 20;
    }

    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y - 3.5, pageWidth - margin * 2, 5.5, 'F');
    }

    doc.text(m.memberId, c1, y);
    doc.text(m.fullName.substring(0, 32), c2, y);
    doc.text(m.phoneNumber, c3, y);
    doc.text(m.gender, c4, y);
    doc.text(m.dateOfBirth || '-', c5, y);
    doc.text((m.department || 'General').substring(0, 22), c6, y);
    doc.text((m.unit || 'Main').substring(0, 20), c7, y);
    doc.text(m.membershipStatus, c8, y);

    y += 5.5;
  });

  const timestamp = new Date().toISOString().split('T')[0];
  doc.save(`${settings.memberIdPrefix}_church_roster_${timestamp}.pdf`);
};

export const exportMembersToCSV = (members: Member[], filename = 'church_members_export.csv'): void => {
  const headers = [
    'Member ID',
    'Full Name',
    'Phone Number',
    'Date of Birth',
    'Gender',
    'Email',
    'Residential Address',
    'Department',
    'Unit/Cell',
    'Membership Status',
    'Baptism Status',
    'Marital Status',
    'Date Joined',
    'Emergency Contact',
    'Emergency Phone',
    'Created Date'
  ];

  const escapeCSV = (val: string | number | undefined | null) => {
    if (val === undefined || val === null) return '""';
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };

  const rows = members.map((m) => [
    escapeCSV(m.memberId),
    escapeCSV(m.fullName),
    escapeCSV(m.phoneNumber),
    escapeCSV(m.dateOfBirth),
    escapeCSV(m.gender),
    escapeCSV(m.email || ''),
    escapeCSV(m.address || ''),
    escapeCSV(m.department || ''),
    escapeCSV(m.unit || ''),
    escapeCSV(m.membershipStatus),
    escapeCSV(m.baptismStatus),
    escapeCSV(m.maritalStatus || ''),
    escapeCSV(m.dateJoined || ''),
    escapeCSV(m.emergencyContact || ''),
    escapeCSV(m.emergencyContactPhone || ''),
    escapeCSV(m.createdAt)
  ]);

  const csvContent = [
    headers.join(','),
    ...rows.map((row) => row.join(','))
  ].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
