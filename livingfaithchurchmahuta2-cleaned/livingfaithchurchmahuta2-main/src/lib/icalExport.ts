import { toWhatsAppNumber } from './phone';
import { BirthdayMember } from '../context/ChurchContext';

// Helper to format ISO date string for iCal (YYYYMMDD)
const formatICalDate = (year: number, monthIndex: number, day: number): string => {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}${m}${d}`;
};

// Generate standard RFC 5545 .ics calendar file content
export const generateBirthdaysICS = (
  celebrants: BirthdayMember[],
  churchName: string = 'Living Faith Church Mahuta, Kaduna',
  calendarTitle: string = 'Church Birthday Celebrants'
): string => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const timeStamp = now.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  const events = celebrants
    .filter((m) => m.birthMonth !== undefined && m.birthDay !== undefined)
    .map((member) => {
      const bMonth = member.birthMonth ?? 0;
      const bDay = member.birthDay ?? 1;
      // Date rolls 29 Feb over to 1 Mar in non-leap years
      const start = new Date(currentYear, bMonth, bDay);
      const startDateStr = formatICalDate(start.getFullYear(), start.getMonth(), start.getDate());
      
      // End date for full day event is next day in iCal format
      const nextDay = new Date(currentYear, bMonth, bDay + 1);
      const endDateStr = formatICalDate(
        nextDay.getFullYear(),
        nextDay.getMonth(),
        nextDay.getDate()
      );

      const ageStr = member.age ? ` (${member.age} yrs)` : '';
      const summary = `🎂 Birthday: ${member.fullName}${ageStr} - LFC Mahuta`;
      
      const cleanPhone = toWhatsAppNumber(member.phoneNumber);
      const descriptionLines = [
        `🎉 LIVING FAITH CHURCH MAHUTA - BIRTHDAY REMINDER`,
        `Celebrant: ${member.fullName}`,
        `Member ID: ${member.memberId}`,
        `Phone: ${member.phoneNumber || 'N/A'}`,
        member.email ? `Email: ${member.email}` : '',
        member.department ? `Department / Unit: ${member.department} (${member.unit || 'Goshen'})` : '',
        `Church: ${churchName}`,
        cleanPhone ? `WhatsApp: https://wa.me/${cleanPhone}` : '',
        `Created from Living Faith Church Portal`
      ].filter(Boolean).join('\\n');

      return [
        'BEGIN:VEVENT',
        `UID:birthday-${member.memberId}-${currentYear}@lfc-mahuta.org`,
        `DTSTAMP:${timeStamp}`,
        `DTSTART;VALUE=DATE:${startDateStr}`,
        `DTEND;VALUE=DATE:${endDateStr}`,
        'RRULE:FREQ=YEARLY',
        `SUMMARY:${summary}`,
        `DESCRIPTION:${descriptionLines}`,
        `LOCATION:${churchName}`,
        'STATUS:CONFIRMED',
        'TRANSP:TRANSPARENT',
        // Alarm 1 day before at 9am
        'BEGIN:VALARM',
        'TRIGGER:-P1D',
        'ACTION:DISPLAY',
        `DESCRIPTION:Reminder: ${member.fullName}'s Birthday is tomorrow!`,
        'END:VALARM',
        // Alarm morning of birthday
        'BEGIN:VALARM',
        'TRIGGER;VALUE=DATE-TIME:' + startDateStr + 'T070000Z',
        'ACTION:DISPLAY',
        `DESCRIPTION:Today is ${member.fullName}'s Birthday! Send blessings!`,
        'END:VALARM',
        'END:VEVENT'
      ].join('\r\n');
    })
    .join('\r\n');

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Living Faith Church Mahuta//Church Portal//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${calendarTitle} - ${churchName}`,
    'X-WR-TIMEZONE:Africa/Lagos',
    events,
    'END:VCALENDAR'
  ].join('\r\n');
};

// Trigger browser file download of the generated .ics file
export const downloadBirthdaysICS = (
  celebrants: BirthdayMember[],
  churchName: string = 'Living Faith Church Mahuta, Kaduna',
  filename: string = 'church_birthday_reminders.ics'
): void => {
  const icsContent = generateBirthdaysICS(celebrants, churchName);
  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
