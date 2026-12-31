import { toWhatsAppNumber } from '../../lib/phone';
import React, { useState, useMemo } from 'react';
import { useChurch } from '../../context/ChurchContext';
import { BirthdayMember } from '../../context/ChurchContext';
import { getInitialsAvatar } from '../../lib/imageUtils';
import { GoogleCalendarSyncModal } from './GoogleCalendarSyncModal';
import { downloadBirthdaysICS } from '../../lib/icalExport';
import {
  createBirthdayCalendarEvent,
  getCachedCalendarToken,
  requestCalendarAccess
} from '../../services/calendarService';
import { sanitizeErrorMessage } from '../../lib/errorSanitizer';
import {
  Cake,
  Calendar,
  Phone,
  MessageSquare,
  Sparkles,
  Users,
  Copy,
  Check,
  Search,
  Gift,
  AlertCircle,
  Filter,
  ArrowRight,
  Clock,
  Award,
  Bell,
  CalendarCheck,
  Download
} from 'lucide-react';

interface BirthdaysViewProps {
  onNavigate: (view: string, memberId?: string) => void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

export const BirthdaysView: React.FC<BirthdaysViewProps> = ({ onNavigate }) => {
  const { 
    members,
    birthdaysToday, 
    birthdaysThisWeek, 
    birthdaysThisMonth, 
    allUpcomingBirthdays,
    settings, 
    showToast 
  } = useChurch();

  const currentMonthIndex = new Date().getMonth();
  const [activeTab, setActiveTab] = useState<'today' | 'week' | 'month' | 'upcoming' | 'allMonths'>('month');
  const [selectedMonth, setSelectedMonth] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [customGreetingTemplate, setCustomGreetingTemplate] = useState<string>(
    `Happy Birthday [Name]! 🎉 On behalf of ${settings.churchName}, we celebrate God's grace, mercy, and supernatural favor upon your life today. May your new year overflow with peace, divine health, and fruitfulness. Have a glorious celebration!`
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Members without a Date of Birth
  const membersWithoutDOB = useMemo(() => {
    return members.filter((m) => !m.dateOfBirth || m.dateOfBirth.trim() === '');
  }, [members]);

  // Counts per month across entire congregation
  const monthCounts = useMemo(() => {
    const counts = Array(12).fill(0);
    allUpcomingBirthdays.forEach((m) => {
      if (typeof m.birthMonth === 'number' && m.birthMonth >= 0 && m.birthMonth < 12) {
        counts[m.birthMonth]++;
      }
    });
    return counts;
  }, [allUpcomingBirthdays]);

  const [isCalendarModalOpen, setIsCalendarModalOpen] = useState<boolean>(false);
  const [syncingMemberId, setSyncingMemberId] = useState<string | null>(null);

  const handleQuickAddGCal = async (member: BirthdayMember) => {
    setSyncingMemberId(member.id);
    try {
      let token = getCachedCalendarToken();
      if (!token) {
        token = await requestCalendarAccess();
      }
      const res = await createBirthdayCalendarEvent(token, member, settings.churchName, new Date().getFullYear());
      showToast('success', `Added Google Calendar reminder for ${member.fullName}!`);
      if (res.htmlLink) {
        window.open(res.htmlLink, '_blank');
      }
    } catch (err) {
      const safe = sanitizeErrorMessage(err, `Failed to add reminder for ${member.fullName}`);
      showToast('error', safe);
    } finally {
      setSyncingMemberId(null);
    }
  };

  // Determine base list based on active tab and filters
  const displayedList = useMemo(() => {
    let list: BirthdayMember[] = [];

    if (activeTab === 'today') {
      list = birthdaysToday;
    } else if (activeTab === 'week') {
      list = birthdaysThisWeek;
    } else if (activeTab === 'month') {
      list = birthdaysThisMonth;
    } else if (activeTab === 'upcoming') {
      list = allUpcomingBirthdays;
    } else if (activeTab === 'allMonths') {
      if (selectedMonth === 'all') {
        list = [...allUpcomingBirthdays].sort((a, b) => {
          const aM = a.birthMonth ?? 0;
          const bM = b.birthMonth ?? 0;
          if (aM !== bM) return aM - bM;
          return (a.birthDay ?? 0) - (b.birthDay ?? 0);
        });
      } else {
        list = allUpcomingBirthdays
          .filter((m) => m.birthMonth === selectedMonth)
          .sort((a, b) => (a.birthDay ?? 0) - (b.birthDay ?? 0));
      }
    }

    // Apply Search Filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.memberId.toLowerCase().includes(q) ||
        m.phoneNumber.includes(q) ||
        (m.department && m.department.toLowerCase().includes(q)) ||
        (m.unit && m.unit.toLowerCase().includes(q))
      );
    }

    return list;
  }, [
    activeTab,
    selectedMonth,
    searchQuery,
    birthdaysToday,
    birthdaysThisWeek,
    birthdaysThisMonth,
    allUpcomingBirthdays
  ]);

  const handleCopyMessage = (name: string, id: string) => {
    const text = customGreetingTemplate.replace('[Name]', name);
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    showToast('success', `Copied birthday greeting for ${name}!`);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Helper for milestone birthdays (e.g. 50th Jubilee, 60th, 70th, 21st, 30th, 40th)
  const getMilestoneBadge = (age: number) => {
    if (age === 50) return { label: '50th Golden Jubilee', color: 'bg-amber-100 text-amber-900 border-amber-300' };
    if (age === 60) return { label: '60th Diamond Year', color: 'bg-red-100 text-red-900 border-red-300' };
    if (age === 70) return { label: '70th Platinum Year', color: 'bg-purple-100 text-purple-900 border-purple-300' };
    if (age === 80) return { label: '80th Octogenarian', color: 'bg-emerald-100 text-emerald-900 border-emerald-300' };
    if (age === 18) return { label: '18th Milestone', color: 'bg-blue-100 text-blue-900 border-blue-300' };
    if (age === 21) return { label: '21st Key of Life', color: 'bg-indigo-100 text-indigo-900 border-indigo-300' };
    if (age % 10 === 0 && age > 0) return { label: `${age}th Decade`, color: 'bg-rose-100 text-rose-900 border-rose-300' };
    return null;
  };

  return (
    <div id="birthdays-view-page" className="space-y-6 animate-fade-in pb-16 lg:pb-8">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl p-6 sm:p-8 text-slate-900 shadow-sm border border-slate-200 relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 text-xs font-black uppercase tracking-wider">
              <Gift className="w-3.5 h-3.5 text-red-600" />
              <span>Congregation Birthday Ministry</span>
            </div>
            <h2 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-950">
              Church Birthday Celebrants
            </h2>
            <p className="text-sm text-slate-600 max-w-xl font-medium">
              View celebrants across all 12 months, send instant WhatsApp greetings, pastoral calls, and SMS blessings to every member on their special day.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <button
              id="download-birthdays-ics-btn"
              onClick={() => {
                downloadBirthdaysICS(
                  allUpcomingBirthdays,
                  settings.churchName,
                  `LFC_Mahuta_Birthday_Reminders_${new Date().getFullYear()}.ics`
                );
                showToast('success', `Exported ${allUpcomingBirthdays.length} birthday events to .ics calendar file!`);
              }}
              className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold px-4 py-3 rounded-2xl text-xs sm:text-sm flex items-center justify-center gap-2 border border-slate-200 transition-all active:scale-98"
              title="Download iCal (.ics) file compatible with Google Calendar, Outlook, and Apple Calendar"
            >
              <Download className="w-4 h-4 text-red-600" />
              <span>Export .ICS</span>
            </button>

            <button
              id="open-google-calendar-sync-btn"
              onClick={() => setIsCalendarModalOpen(true)}
              className="bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white font-extrabold px-5 py-3 rounded-2xl text-xs sm:text-sm flex items-center justify-center gap-2.5 shadow-md shadow-red-600/20 transition-all active:scale-98"
            >
              <CalendarCheck className="w-4 h-4" />
              <span>Link to Super Admin Calendars</span>
            </button>
          </div>
        </div>
      </div>

      {/* Missing Date of Birth Warning if any */}
      {membersWithoutDOB.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-900 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-bold">
                {membersWithoutDOB.length} Member{membersWithoutDOB.length > 1 ? 's' : ''} have no Date of Birth recorded
              </p>
              <p className="text-xs text-amber-700">
                Update their profiles so they appear in the birthday directory.
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigate('members')}
            className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 self-start sm:self-center transition-colors flex items-center gap-1.5"
          >
            <span>View Member Directory</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main View Tabs */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-3">
          {/* Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
            <button
              onClick={() => {
                setActiveTab('today');
                setSelectedMonth('all');
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                activeTab === 'today'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-black'
              }`}
            >
              <Cake className="w-3.5 h-3.5" />
              <span>Today ({birthdaysToday.length})</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('week');
                setSelectedMonth('all');
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                activeTab === 'week'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-black'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Next 7 Days ({birthdaysThisWeek.length})</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('month');
                setSelectedMonth('all');
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                activeTab === 'month'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-black'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>This Month ({birthdaysThisMonth.length})</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('upcoming');
                setSelectedMonth('all');
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                activeTab === 'upcoming'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-black'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>All Upcoming ({allUpcomingBirthdays.length})</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('allMonths');
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all whitespace-nowrap ${
                activeTab === 'allMonths'
                  ? 'bg-red-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-black'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>12-Month Calendar</span>
            </button>
          </div>

          {/* Search box */}
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search celebrant, phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500 font-medium"
            />
          </div>
        </div>

        {/* 12-Month Selector Pills (Always visible or when 12-Month view selected) */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Calendar className="w-3 h-3 text-red-600" />
              Filter by Birth Month
            </span>
            {selectedMonth !== 'all' && (
              <button
                onClick={() => setSelectedMonth('all')}
                className="text-[11px] font-bold text-red-600 hover:text-red-700"
              >
                Clear Month Filter
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-none">
            <button
              onClick={() => {
                setSelectedMonth('all');
                if (activeTab !== 'allMonths') setActiveTab('allMonths');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                selectedMonth === 'all' && activeTab === 'allMonths'
                  ? 'bg-black text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              All ({allUpcomingBirthdays.length})
            </button>

            {MONTH_SHORT.map((monthName, idx) => {
              const count = monthCounts[idx];
              const isSelected = selectedMonth === idx;
              const isCurrent = idx === currentMonthIndex;

              return (
                <button
                  key={monthName}
                  onClick={() => {
                    setSelectedMonth(idx);
                    setActiveTab('allMonths');
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all whitespace-nowrap ${
                    isSelected
                      ? 'bg-red-600 text-white shadow-xs'
                      : isCurrent
                      ? 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <span>{monthName}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : isCurrent
                        ? 'bg-red-200 text-red-900'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Celebrant List Grid */}
      {displayedList.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-slate-200 shadow-sm space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-red-50 text-red-600 mx-auto flex items-center justify-center shadow-xs">
            <Cake className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900">No Celebrants Found</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              {searchQuery
                ? `No members matching "${searchQuery}" in this birthday timeframe.`
                : selectedMonth !== 'all'
                ? `No members have birthdays recorded in ${MONTH_NAMES[selectedMonth]}.`
                : activeTab === 'today'
                ? 'There are no church members celebrating birthdays today.'
                : activeTab === 'week'
                ? 'No birthdays in the next 7 days. Switch to "This Month" or "12-Month Calendar" to see all members.'
                : 'No members found for this selection.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
              >
                Clear Search
              </button>
            )}
            <button
              onClick={() => {
                setActiveTab('allMonths');
                setSelectedMonth('all');
                setSearchQuery('');
              }}
              className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-xs transition-colors"
            >
              View Full 12-Month Directory
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedList.map((member) => {
            const formattedGreeting = customGreetingTemplate.replace('[Name]', member.fullName);
            const whatsappUrl = `https://wa.me/${toWhatsAppNumber(member.phoneNumber)}?text=${encodeURIComponent(
              formattedGreeting
            )}`;
            const milestone = getMilestoneBadge(member.age);

            return (
              <div
                key={member.id}
                className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm hover:shadow-md transition-all space-y-4 relative overflow-hidden flex flex-col justify-between"
              >
                <div className="space-y-3">
                  {/* Top Row: Avatar, Name, Birthday */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {member.photoURL ? (
                        <img
                          src={member.photoURL}
                          alt={member.fullName}
                          className="w-14 h-14 rounded-2xl object-cover border-2 border-red-500 shadow-sm shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-2xl bg-red-100 text-red-900 font-extrabold text-sm flex items-center justify-center shrink-0 border border-red-200">
                          {getInitialsAvatar(member.fullName)}
                        </div>
                      )}
                      <div>
                        <h4
                          onClick={() => onNavigate('profile', member.memberId)}
                          className="font-bold text-slate-900 text-sm hover:text-red-600 cursor-pointer line-clamp-1"
                        >
                          {member.fullName}
                        </h4>
                        <p className="text-xs text-red-600 font-bold flex items-center gap-1 mt-0.5">
                          <Cake className="w-3.5 h-3.5" />
                          <span>{member.formattedBirthday}</span>
                          <span className="text-slate-600">• Turning {member.age}</span>
                        </p>
                        <p className="text-[10px] text-slate-500 font-semibold mt-0.5">
                          {member.daysUntilBirthday === 0 ? (
                            <span className="text-emerald-700 font-black bg-emerald-50 px-1.5 py-0.5 rounded">
                              🎉 Celebrating Today!
                            </span>
                          ) : member.daysUntilBirthday === 1 ? (
                            <span className="text-amber-700 font-bold">Tomorrow</span>
                          ) : (
                            <span>In {member.daysUntilBirthday} days</span>
                          )}
                        </p>
                      </div>
                    </div>

                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 shrink-0">
                      {member.memberId}
                    </span>
                  </div>

                  {/* Milestone Badge if applicable */}
                  {milestone && (
                    <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-black border ${milestone.color}`}>
                      <Award className="w-3.5 h-3.5" />
                      <span>{milestone.label}</span>
                    </div>
                  )}

                  {/* Department & Unit Info */}
                  <div className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-100">
                    <p className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="font-semibold text-slate-700">{member.phoneNumber}</span>
                    </p>
                    <p className="text-slate-500 line-clamp-1">
                      <span className="font-semibold text-slate-700">{member.department || 'General Assembly'}</span>
                      {member.unit && <span> • WSF: {member.unit}</span>}
                    </p>
                  </div>
                </div>

                {/* Direct Action Buttons */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <a
                    href={`tel:${member.phoneNumber}`}
                    className="flex-1 py-2 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5 text-slate-500" />
                    <span>Call</span>
                  </a>

                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex-1 py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </a>

                  <button
                    onClick={() => handleQuickAddGCal(member)}
                    disabled={syncingMemberId === member.id}
                    className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-red-600 hover:bg-red-50 hover:border-red-200 transition-colors disabled:opacity-50"
                    title="Add Birthday Reminder to Google Calendar"
                  >
                    {syncingMemberId === member.id ? (
                      <Bell className="w-4 h-4 text-red-600 animate-spin" />
                    ) : (
                      <Calendar className="w-4 h-4 text-slate-600" />
                    )}
                  </button>

                  <button
                    onClick={() => handleCopyMessage(member.fullName, member.id)}
                    className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors"
                    title="Copy Pastoral Greeting Message"
                  >
                    {copiedId === member.id ? (
                      <Check className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Customizable Birthday Greeting Template */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-3">
        <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
          <Sparkles className="w-4 h-4 text-red-600" />
          <span>Pastoral Birthday Greeting Template</span>
        </div>
        <p className="text-xs text-slate-500">
          This customized pastoral blessing message is auto-filled when you click WhatsApp or copy greetings. Use <code className="bg-slate-100 px-1 py-0.5 rounded text-red-800 font-bold">[Name]</code> as the member name placeholder.
        </p>
        <textarea
          value={customGreetingTemplate}
          onChange={(e) => setCustomGreetingTemplate(e.target.value)}
          rows={3}
          className="w-full text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl p-3 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-500 font-medium text-slate-800"
        />
      </div>

      {/* Google Calendar Sync Modal Dialog */}
      <GoogleCalendarSyncModal
        isOpen={isCalendarModalOpen}
        onClose={() => setIsCalendarModalOpen(false)}
        celebrantsThisMonth={birthdaysThisMonth}
        allCelebrants={allUpcomingBirthdays}
        currentMonthName={MONTH_NAMES[currentMonthIndex]}
        churchName={settings.churchName}
        onToast={showToast}
      />
    </div>
  );
};
