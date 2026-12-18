'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { SerializedAppointment } from '@/lib/appointments/schema';
import type { SerializedWorkoutSession } from './CalendarView';
import AppointmentBlock from './AppointmentBlock';
import WorkoutSessionBlock from './WorkoutSessionBlock';

type ViewMode = 'day' | 'week' | 'month';

interface CalendarGridProps {
  appointments: SerializedAppointment[];
  workoutSessions?: SerializedWorkoutSession[];
  patientNames: Record<string, string>; // patientUid -> name
  viewMode: ViewMode;
  currentDate: Date;
  onAppointmentClick: (appointment: SerializedAppointment) => void;
  /** Book at a free spot: the date and a start time already inside the booking hours. */
  onSlotClick?: (date: string, time: string) => void;
}

export default function CalendarGrid({
  appointments,
  workoutSessions = [],
  patientNames,
  viewMode,
  currentDate,
  onAppointmentClick,
  onSlotClick,
}: CalendarGridProps) {
  if (viewMode === 'week') {
    return (
      <WeekView
        appointments={appointments}
        workoutSessions={workoutSessions}
        patientNames={patientNames}
        currentDate={currentDate}
        onAppointmentClick={onAppointmentClick}
        onSlotClick={onSlotClick}
      />
    );
  }

  if (viewMode === 'month') {
    return (
      <MonthView
        appointments={appointments}
        workoutSessions={workoutSessions}
        patientNames={patientNames}
        currentDate={currentDate}
        onAppointmentClick={onAppointmentClick}
        onSlotClick={onSlotClick}
      />
    );
  }

  return (
    <DayView
      appointments={appointments}
      workoutSessions={workoutSessions}
      patientNames={patientNames}
      currentDate={currentDate}
      onAppointmentClick={onAppointmentClick}
      onSlotClick={onSlotClick}
    />
  );
}

/* ---------- shared pieces ---------- */

const CARD = 'overflow-hidden rounded-xl border border-[#E3E8E6] bg-white';
const LINE = 'border-[#E3E8E6]';

/** "3 booked", counting what is actually on that day - not cancelled visits. */
function bookedLabel(appointments: SerializedAppointment[], sessions: SerializedWorkoutSession[]) {
  const n =
    appointments.filter((a) => a.status !== 'cancelled').length +
    sessions.filter((s) => s.status !== 'cancelled').length;
  return n ? `${n} booked` : 'Nothing booked';
}

function groupByDate<T extends { date: string }>(rows: T[]): Record<string, T[]> {
  return rows.reduce((acc, row) => {
    (acc[row.date] ??= []).push(row);
    return acc;
  }, {} as Record<string, T[]>);
}

/*
 * Booking by clicking the calendar. Appointments are booked in quarter hours
 * across the whole day, 00:00 to 23:45 (the booking form's times), never in the
 * past: an hour already under way books from the next quarter hour.
 */
const LAST_BOOKABLE = 23 * 60 + 45;

/** The first bookable start time at or after `fromMinutes` on `date`, or null if none is left that day. */
function bookableTime(date: string, fromMinutes: number): string | null {
  const now = new Date();
  const today = formatDate(now);
  if (date < today) return null;
  let start = Math.max(fromMinutes, 0);
  if (date === today) {
    const next = Math.ceil((now.getHours() * 60 + now.getMinutes() + 1) / 15) * 15;
    start = Math.max(start, next);
  }
  if (start > LAST_BOOKABLE) return null;
  return `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`;
}

/** An hour cell's booking time: inside that hour, or null when the hour is gone. */
function slotBooking(date: string, time: string): string | null {
  const hour = parseInt(time.split(':')[0]);
  const at = bookableTime(date, hour * 60);
  return at && parseInt(at.split(':')[0]) === hour ? at : null;
}

/**
 * Click handling for a free area of the grid. Clicks on an appointment or a
 * session (both buttons) are theirs, not a booking.
 */
function bookOnClick(onSlotClick: CalendarGridProps['onSlotClick'], date: string, time: string | null) {
  if (!onSlotClick || !time) return undefined;
  return (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    onSlotClick(date, time);
  };
}

/** The hint an empty, bookable cell shows on hover. */
function BookHint({ time }: { time: string }) {
  return (
    <span className="pointer-events-none flex h-full min-h-[48px] items-center justify-center rounded-md border border-dashed border-[#0F8A73]/50 bg-[#E6F3EF] text-xs font-semibold text-[#0F8A73] opacity-0 transition-opacity group-hover:opacity-100">
      + Book {time}
    </span>
  );
}

/**
 * Where "now" falls down the grid, measured from the actual hour row in the
 * DOM rather than assumed from a fixed row height - a row with several
 * stacked appointments grows past the base `min-h-[58px]`, and a line placed
 * by a flat px-per-hour formula drifts above where its hour really sits once
 * that happens. A resize observer on the scroller catches a row changing
 * height the moment it does, and a timer keeps it moving with the clock.
 */
function useNowOffset(scroller: React.RefObject<HTMLDivElement | null>, show: boolean): number | null {
  const [top, setTop] = useState<number | null>(null);

  useEffect(() => {
    if (!show) {
      const id = setTimeout(() => setTop(null), 0);
      return () => clearTimeout(id);
    }
    const measure = () => {
      const now = new Date();
      const row = scroller.current?.querySelector<HTMLElement>(
        `[data-hour="${String(now.getHours()).padStart(2, '0')}:00"]`
      );
      setTop(row ? row.offsetTop + (now.getMinutes() / 60) * row.offsetHeight : null);
    };
    const first = setTimeout(measure, 0);
    const timer = setInterval(measure, 30_000);
    const observer = scroller.current ? new ResizeObserver(measure) : null;
    if (scroller.current && observer) observer.observe(scroller.current);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      observer?.disconnect();
    };
  }, [show, scroller]);

  return top;
}

/** A thin red line across the grid at the current time - only drawn while today is on screen. */
function NowLine({ top }: { top: number }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 z-10" style={{ top }}>
      <span className="absolute left-0 -mt-1 h-2 w-2 rounded-full bg-[#D64545]" />
      <div className="h-0.5 bg-[#D64545]" />
    </div>
  );
}

// Week View Component
function WeekView({
  appointments,
  workoutSessions = [],
  patientNames,
  currentDate,
  onAppointmentClick,
  onSlotClick,
}: Omit<CalendarGridProps, 'viewMode'>) {
  const weekDays = getWeekDays(currentDate);
  const timeSlots = generateTimeSlots(GRID_FIRST_HOUR, GRID_LAST_HOUR);
  const appointmentsByDate = groupByDate(appointments);
  const scroller = useScrollToWorkingDay(weekDays.flatMap((d) => appointmentsByDate[d.date] ?? []));
  const sessionsByDate = groupByDate(workoutSessions);
  const columns = { gridTemplateColumns: '64px repeat(7, minmax(128px, 1fr))' };
  const nowTop = useNowOffset(scroller, weekDays.some((d) => d.isToday));

  return (
    <div className={CARD}>
      <div className="overflow-x-auto">
        <div className="min-w-[960px]">
          {/* Header with days */}
          <div className={`grid border-b ${LINE}`} style={columns}>
            <div className="px-3 py-3 text-sm font-semibold leading-tight text-[#1A1F1E]">
              Week
              <br />
              {isoWeek(currentDate)}
            </div>
            {weekDays.map((day) => (
              <div
                key={day.date}
                className={`border-l px-3 py-3 ${LINE} ${day.isToday ? 'bg-[#E6F3EF]' : 'bg-[#F7F9F8]'}`}
              >
                <p className={`text-sm font-semibold ${day.isToday ? 'text-[#0F8A73]' : 'text-[#1A1F1E]'}`}>
                  {day.dayName} {day.dayNumber}
                </p>
                <p className="text-xs text-[#6B7572]">
                  {bookedLabel(appointmentsByDate[day.date] ?? [], sessionsByDate[day.date] ?? [])}
                </p>
              </div>
            ))}
          </div>

          {/* Time slots */}
          <div ref={scroller} className="relative max-h-[620px] overflow-y-auto">
            {nowTop !== null && <NowLine top={nowTop} />}
            {timeSlots.map((time) => (
              <div key={time} data-hour={time} className={`grid border-b last:border-b-0 ${LINE}`} style={columns}>
                <div className="px-3 pt-2 text-right text-xs text-[#6B7572]">{time}</div>

                {weekDays.map((day) => {
                  const appointmentsInSlot = (appointmentsByDate[day.date] ?? []).filter((appt) =>
                    isInTimeSlot(appt.startTime, time)
                  );
                  const sessionsInSlot = (sessionsByDate[day.date] ?? []).filter((session) =>
                    isSessionInTimeSlot(session, time)
                  );

                  const bookAt = onSlotClick ? slotBooking(day.date, time) : null;
                  const empty = !appointmentsInSlot.length && !sessionsInSlot.length;

                  return (
                    <div
                      key={`${day.date}-${time}`}
                      onClick={bookOnClick(onSlotClick, day.date, bookAt)}
                      title={bookAt ? `Book ${day.dayName} ${day.dayNumber} at ${bookAt}` : undefined}
                      className={`group min-h-[58px] space-y-1 border-l p-1 ${LINE} ${
                        bookAt ? 'cursor-pointer transition-colors hover:bg-[#F7F9F8]' : ''
                      }`}
                    >
                      {bookAt && empty && <BookHint time={bookAt} />}
                      {appointmentsInSlot.map((appt) => (
                        <AppointmentBlock
                          key={appt.id}
                          appointment={appt}
                          patientName={patientNames[appt.patientUid] || 'Unknown'}
                          onClick={() => onAppointmentClick(appt)}
                        />
                      ))}
                      {sessionsInSlot.map((session) => (
                        <WorkoutSessionBlock
                          key={session.id}
                          session={session}
                          patientName={patientNames[session.patientUid] || 'Unknown'}
                        />
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// Month View Component
function MonthView({
  appointments,
  workoutSessions = [],
  patientNames,
  currentDate,
  onAppointmentClick,
  onSlotClick,
}: Omit<CalendarGridProps, 'viewMode'>) {
  const monthDays = getMonthDays(currentDate);
  const weekDayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const appointmentsByDate = groupByDate(appointments);
  const sessionsByDate = groupByDate(workoutSessions);

  return (
    <div className={CARD}>
      <div className="overflow-x-auto">
      <div className="min-w-[700px]">
      {/* Header with weekday names */}
      <div className={`grid grid-cols-7 border-b bg-[#F7F9F8] ${LINE}`}>
        {weekDayNames.map((name) => (
          <div key={name} className="px-3 py-2.5 text-xs font-semibold text-[#6B7572]">
            {name}
          </div>
        ))}
      </div>

      {/* Calendar grid */}
      <div className="grid grid-cols-7">
        {monthDays.map((day, index) => {
          const dayAppointments = day.date ? appointmentsByDate[day.date] ?? [] : [];
          const daySessions = day.date ? sessionsByDate[day.date] ?? [] : [];
          const totalItems = dayAppointments.length + daySessions.length;
          // A whole day books its first free time: 09:00, or later today.
          const bookAt = onSlotClick && day.date ? bookableTime(day.date, 9 * 60) : null;

          return (
            <div
              key={index}
              onClick={day.date ? bookOnClick(onSlotClick, day.date, bookAt) : undefined}
              title={bookAt ? `Book ${day.dayNumber} at ${bookAt}` : undefined}
              className={`group min-h-[112px] border-b border-r p-1.5 ${LINE} ${!day.date ? 'bg-[#F7F9F8]' : ''} ${
                bookAt ? 'cursor-pointer transition-colors hover:bg-[#F7F9F8]' : ''
              }`}
            >
              {day.date && (
                <>
                  <p
                    className={`mb-1 inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold ${
                      day.isToday ? 'bg-[#0F8A73] text-white' : 'text-[#1A1F1E]'
                    }`}
                  >
                    {day.dayNumber}
                  </p>
                  <div className="space-y-1">
                    {dayAppointments.slice(0, 2).map((appt) => (
                      <AppointmentBlock
                        key={appt.id}
                        appointment={appt}
                        patientName={patientNames[appt.patientUid] || 'Unknown'}
                        onClick={() => onAppointmentClick(appt)}
                        compact
                      />
                    ))}
                    {daySessions.slice(0, Math.max(0, 3 - dayAppointments.length)).map((session) => (
                      <WorkoutSessionBlock
                        key={session.id}
                        session={session}
                        patientName={patientNames[session.patientUid] || 'Unknown'}
                        compact
                      />
                    ))}
                    {totalItems > 3 && (
                      <p className="pl-1 text-[11px] font-medium text-[#6B7572]">+{totalItems - 3} more</p>
                    )}
                    {bookAt && (
                      <p className="pointer-events-none rounded-md px-1 py-0.5 text-[11px] font-semibold text-[#0F8A73] opacity-0 transition-opacity group-hover:opacity-100">
                        + Book
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
      </div>
      </div>
    </div>
  );
}

// Day View Component
function DayView({
  appointments,
  workoutSessions = [],
  patientNames,
  currentDate,
  onAppointmentClick,
  onSlotClick,
}: Omit<CalendarGridProps, 'viewMode'>) {
  const timeSlots = generateTimeSlots(GRID_FIRST_HOUR, GRID_LAST_HOUR);
  const dateStr = formatDate(currentDate);
  const dayAppointments = appointments
    .filter((appt) => appt.date === dateStr)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const scroller = useScrollToWorkingDay(dayAppointments);
  const daySessions = workoutSessions.filter((session) => session.date === dateStr);
  const isToday = dateStr === formatDate(new Date());
  const nowTop = useNowOffset(scroller, isToday);

  return (
    <div className={CARD}>
      <div className={`border-b px-4 py-3 ${LINE} ${isToday ? 'bg-[#E6F3EF]' : 'bg-[#F7F9F8]'}`}>
        <p className={`text-sm font-semibold ${isToday ? 'text-[#0F8A73]' : 'text-[#1A1F1E]'}`}>
          {currentDate.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
        <p className="text-xs text-[#6B7572]">{bookedLabel(dayAppointments, daySessions)}</p>
      </div>

      <div ref={scroller} className="relative max-h-[700px] overflow-y-auto">
        {nowTop !== null && <NowLine top={nowTop} />}
        {timeSlots.map((time) => {
          const appointmentsInSlot = dayAppointments.filter((appt) => isInTimeSlot(appt.startTime, time));
          const sessionsInSlot = daySessions.filter((session) => isSessionInTimeSlot(session, time));
          const bookAt = onSlotClick ? slotBooking(dateStr, time) : null;

          return (
            <div key={time} data-hour={time} className={`flex border-b last:border-b-0 ${LINE}`}>
              <div className="w-16 flex-shrink-0 px-3 pt-2 text-right text-xs text-[#6B7572]">{time}</div>
              <div
                onClick={bookOnClick(onSlotClick, dateStr, bookAt)}
                title={bookAt ? `Book at ${bookAt}` : undefined}
                className={`group grid min-h-[58px] flex-1 grid-cols-1 gap-1 border-l p-1 sm:grid-cols-2 xl:grid-cols-3 ${LINE} ${
                  bookAt ? 'cursor-pointer transition-colors hover:bg-[#F7F9F8]' : ''
                }`}
              >
                {bookAt && !appointmentsInSlot.length && !sessionsInSlot.length && <BookHint time={bookAt} />}
                {appointmentsInSlot.map((appt) => (
                  <AppointmentBlock
                    key={appt.id}
                    appointment={appt}
                    patientName={patientNames[appt.patientUid] || 'Unknown'}
                    onClick={() => onAppointmentClick(appt)}
                  />
                ))}
                {sessionsInSlot.map((session) => (
                  <WorkoutSessionBlock
                    key={session.id}
                    session={session}
                    patientName={patientNames[session.patientUid] || 'Unknown'}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Helper functions

// Define time ranges for time of day categories
const TIME_OF_DAY_RANGES = {
  morning: { start: 6, end: 12 },    // 06:00 - 11:59
  afternoon: { start: 12, end: 17 }, // 12:00 - 16:59
  evening: { start: 17, end: 21 },   // 17:00 - 20:59
};

/** The hours the week and day grids draw: the whole day, 00:00 to 23:00. */
const GRID_FIRST_HOUR = 0;
const GRID_LAST_HOUR = 23;

/** Where the grid opens: the working morning, or earlier if a visit is booked earlier. */
const OPEN_AT_HOUR = 7;

/**
 * Scrolls a 24-hour grid to the working day when it appears, so the physio
 * does not open on empty night hours; the rest of the day is a scroll away.
 */
function useScrollToWorkingDay(appointments: SerializedAppointment[]) {
  const ref = useRef<HTMLDivElement>(null);
  const earliest = appointments.reduce(
    (h, a) => Math.min(h, parseInt(a.startTime.split(':')[0]) || OPEN_AT_HOUR),
    OPEN_AT_HOUR
  );
  useEffect(() => {
    const row = ref.current?.querySelector<HTMLElement>(`[data-hour="${String(earliest).padStart(2, '0')}:00"]`);
    if (ref.current && row) ref.current.scrollTop = row.offsetTop;
  }, [earliest]);
  return ref;
}

/**
 * Whether a session is drawn in this hour. Each session is drawn in exactly
 * ONE slot: its specific time's hour, or else the first hour of its part of the
 * day. Matching every hour of the range drew a morning session four times.
 * Clamped to the grid, so a 06:30 or 21:00 session still appears somewhere.
 */
function isSessionInTimeSlot(
  session: SerializedWorkoutSession,
  slotTime: string
): boolean {
  const slotHour = parseInt(slotTime.split(':')[0]);

  const hour = session.specificTime
    ? parseInt(session.specificTime.split(':')[0])
    : TIME_OF_DAY_RANGES[session.timeOfDay].start;

  return slotHour === Math.min(Math.max(hour, GRID_FIRST_HOUR), GRID_LAST_HOUR);
}

function getWeekDays(date: Date) {
  const days = [];
  const startOfWeek = new Date(date);
  const dayOfWeek = startOfWeek.getDay();
  const diff = dayOfWeek === 0 ? -6 : 1 - dayOfWeek; // Monday as first day
  startOfWeek.setDate(startOfWeek.getDate() + diff);

  const today = formatDate(new Date());

  for (let i = 0; i < 7; i++) {
    const currentDay = new Date(startOfWeek);
    currentDay.setDate(startOfWeek.getDate() + i);
    const dateStr = formatDate(currentDay);

    days.push({
      date: dateStr,
      dayName: currentDay.toLocaleDateString('en-US', { weekday: 'short' }),
      dayNumber: currentDay.getDate(),
      isToday: dateStr === today,
    });
  }

  return days;
}

function getMonthDays(date: Date) {
  const year = date.getFullYear();
  const month = date.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const today = formatDate(new Date());

  const days = [];

  // Add empty cells for days before month starts
  const startDayOfWeek = firstDay.getDay();
  for (let i = 0; i < startDayOfWeek; i++) {
    days.push({ date: null, dayNumber: 0, isToday: false });
  }

  // Add all days in month
  for (let day = 1; day <= lastDay.getDate(); day++) {
    const currentDate = new Date(year, month, day);
    const dateStr = formatDate(currentDate);
    days.push({
      date: dateStr,
      dayNumber: day,
      isToday: dateStr === today,
    });
  }

  return days;
}

function generateTimeSlots(startHour: number, endHour: number) {
  const slots = [];
  for (let hour = startHour; hour <= endHour; hour++) {
    slots.push(`${String(hour).padStart(2, '0')}:00`);
  }
  return slots;
}

function isInTimeSlot(appointmentTime: string, slotTime: string) {
  // Check if appointment starts in this hour
  const apptHour = parseInt(appointmentTime.split(':')[0]);
  const slotHour = parseInt(slotTime.split(':')[0]);
  return apptHour === slotHour;
}

/** ISO-8601 week number - the "Week 39" in the grid's corner. */
function isoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
