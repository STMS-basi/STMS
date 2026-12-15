import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { Observable, catchError, map, of, tap } from 'rxjs';
import { AuthService } from './auth.service';

export interface StudentItem {
  readonly studentId: number;
  readonly parentId?: number;
  readonly parentEmail?: string;
  readonly fullName: string;
  readonly grade: string;
  readonly className: string;
  readonly dateOfBirth?: string;
  readonly notes?: string;
}

export interface CreateStudentPayload {
  readonly fullName: string;
  readonly grade: string;
  readonly className: string;
  readonly dateOfBirth?: string;
  readonly notes?: string;
}

const LOCAL_STUDENTS_KEY = 'stms_parent_students';

@Injectable({
  providedIn: 'root',
})
export class StudentService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);

  private readonly studentsSignal = signal<StudentItem[]>(this.loadStoredStudents());
  public readonly students = this.studentsSignal.asReadonly();
  private readonly lastErrorStatusSignal = signal<number | null>(null);
  public readonly lastErrorStatus = this.lastErrorStatusSignal.asReadonly();
  private activeStorageKey = this.getStorageKey();

  constructor() {
    effect(() => {
      const nextKey = this.getStorageKey();
      if (nextKey !== this.activeStorageKey) {
        this.activeStorageKey = nextKey;
        untracked(() => {
          this.studentsSignal.set(this.loadStoredStudents());
        });
      }
    });
  }

  public clearInMemoryStudents(): void {
    this.studentsSignal.set([]);
  }

  public getParentEmail(): string {
    return this.authService.userEmail()?.trim().toLowerCase() || 'guest';
  }

  private getStorageKey(): string {
    return `${LOCAL_STUDENTS_KEY}_${this.getParentEmail()}`;
  }

  private isLegacyDemoStudent(student: StudentItem): boolean {
    return (
      (student.studentId === 101 && student.fullName === 'Yousef Al Basi') ||
      (student.studentId === 102 && student.fullName === 'Layan Al Basi')
    );
  }

  private loadStoredStudents(): StudentItem[] {
    if (!this.authService.isAuthenticated()) {
      return [];
    }

    const currentEmail = this.authService.userEmail()?.trim().toLowerCase();
    if (!currentEmail) {
      return [];
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const stored = localStorage.getItem(this.getStorageKey());
        if (stored) {
          const parsed = JSON.parse(stored) as StudentItem[];
          if (Array.isArray(parsed)) {
            return parsed.filter(
              (s) =>
                !this.isLegacyDemoStudent(s) &&
                s.parentEmail?.trim().toLowerCase() === currentEmail
            );
          }
        }
      }
    } catch {
      // Ignore storage read errors
    }

    return [];
  }

  private persistStoredStudents(items: StudentItem[]): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(this.getStorageKey(), JSON.stringify(items));
      }
    } catch {
      // Ignore storage write errors
    }
  }

  public fetchStudents(): Observable<StudentItem[]> {
    const currentLocal = this.loadStoredStudents();
    this.studentsSignal.set(currentLocal);
    this.lastErrorStatusSignal.set(null);

    return this.http.get<StudentItem[]>('/api/students').pipe(
      tap((students) => {
        this.lastErrorStatusSignal.set(null);
        if (Array.isArray(students)) {
          const parentEmail = this.getParentEmail();
          const scoped = students.map((s) => ({
            ...s,
            parentEmail: s.parentEmail || parentEmail,
          }));
          this.studentsSignal.set(scoped);
          this.persistStoredStudents(scoped);
        }
      }),
      catchError((err: unknown) => {
        const status = err instanceof HttpErrorResponse ? err.status : 0;
        this.lastErrorStatusSignal.set(status);
        return of(currentLocal);
      })
    );
  }

  /** Fetch strictly from GET /api/students for the authenticated user without reading localStorage fallback. */
  public fetchLiveStudents(): Observable<StudentItem[]> {
    if (!this.authService.isAuthenticated()) {
      this.lastErrorStatusSignal.set(null);
      this.studentsSignal.set([]);
      return of([]);
    }

    this.lastErrorStatusSignal.set(null);
    this.studentsSignal.set([]);
    const parentEmail = this.getParentEmail();

    return this.http.get<StudentItem[]>('/api/students').pipe(
      tap((students) => {
        this.lastErrorStatusSignal.set(null);
        const scoped = Array.isArray(students)
          ? students.map((s) => ({
              ...s,
              parentEmail: (s.parentEmail || parentEmail).toLowerCase(),
            }))
          : [];
        this.studentsSignal.set(scoped);
        this.persistStoredStudents(scoped);
      }),
      catchError((err: unknown) => {
        const status = err instanceof HttpErrorResponse ? err.status : 0;
        this.lastErrorStatusSignal.set(status);
        this.studentsSignal.set([]);
        return of([]);
      })
    );
  }

  public addStudent(payload: CreateStudentPayload): Observable<{ success: boolean; studentId: number }> {
    const trimmedFullName = payload.fullName.trim();
    const trimmedGrade = payload.grade.trim();
    const trimmedClassName = payload.className.trim();
    const trimmedNotes = payload.notes?.trim() || undefined;

    return this.http
      .post<{ message?: string; studentId: number }>('/api/students', {
        fullName: trimmedFullName,
        grade: trimmedGrade,
        className: trimmedClassName,
        dateOfBirth: payload.dateOfBirth || null,
        notes: trimmedNotes || null,
      })
      .pipe(
        map((res) => {
          const createdId = Number(res?.studentId ?? 0) || Date.now();
          const newStudent: StudentItem = {
            studentId: createdId,
            parentEmail: this.getParentEmail(),
            fullName: trimmedFullName,
            grade: trimmedGrade,
            className: trimmedClassName,
            dateOfBirth: payload.dateOfBirth,
            notes: trimmedNotes,
          };
          const updated = [...this.studentsSignal(), newStudent];
          this.studentsSignal.set(updated);
          this.persistStoredStudents(updated);
          this.lastErrorStatusSignal.set(null);
          return { success: true, studentId: createdId };
        })
      );
  }

  public updateStudent(id: number, payload: CreateStudentPayload): Observable<{ success: boolean }> {
    const current = this.studentsSignal().find((s) => s.studentId === id);
    if (!current || (current.parentEmail && current.parentEmail !== this.getParentEmail())) {
      return of({ success: false });
    }

    const trimmedFullName = payload.fullName.trim();
    const trimmedGrade = payload.grade.trim();
    const trimmedClassName = payload.className.trim();
    const trimmedNotes = payload.notes?.trim() || undefined;

    return this.http
      .put(`/api/students/${id}`, {
        fullName: trimmedFullName,
        grade: trimmedGrade,
        className: trimmedClassName,
        dateOfBirth: payload.dateOfBirth || null,
        notes: trimmedNotes || null,
      })
      .pipe(
        map(() => {
          const updated = this.studentsSignal().map((s) =>
            s.studentId === id
              ? {
                  ...s,
                  fullName: trimmedFullName,
                  grade: trimmedGrade,
                  className: trimmedClassName,
                  dateOfBirth: payload.dateOfBirth,
                  notes: trimmedNotes,
                }
              : s
          );
          this.studentsSignal.set(updated);
          this.persistStoredStudents(updated);
          this.lastErrorStatusSignal.set(null);
          return { success: true };
        })
      );
  }

  public deleteStudent(id: number): Observable<{ success: boolean }> {
    const current = this.studentsSignal().find((s) => s.studentId === id);
    if (!current || (current.parentEmail && current.parentEmail !== this.getParentEmail())) {
      return of({ success: false });
    }

    return this.http.delete(`/api/students/${id}`).pipe(
      map(() => {
        const updated = this.studentsSignal().filter((s) => s.studentId !== id);
        this.studentsSignal.set(updated);
        this.persistStoredStudents(updated);
        this.lastErrorStatusSignal.set(null);
        return { success: true };
      })
    );
  }
}
