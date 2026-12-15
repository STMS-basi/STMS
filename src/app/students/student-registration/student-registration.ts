import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Header } from '../../header/header';
import { PreferencesService } from '../../services/preferences.service';
import { CreateStudentPayload, StudentItem, StudentService } from '../../services/student.service';
import { nonBlankValidator } from '../../parent-registration/parent-registration';

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function pastDateValidator(control: AbstractControl): ValidationErrors | null {
  const raw = typeof control.value === 'string' ? control.value.trim() : '';
  if (!raw) {
    return null;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) {
    return { invalidDate: true };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(year, month - 1, day);

  if (
    year < 1900 ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return { invalidDate: true };
  }

  if (raw > getLocalTodayIso()) {
    return { futureDate: true };
  }

  return null;
}

@Component({
  selector: 'app-student-registration',
  imports: [ReactiveFormsModule, RouterLink, Header],
  templateUrl: './student-registration.html',
  styleUrl: './student-registration.css',
})
export class StudentRegistration implements OnInit {
  protected readonly prefs = inject(PreferencesService);
  protected readonly t = this.prefs.t;

  private readonly fb = inject(NonNullableFormBuilder);
  private readonly studentService = inject(StudentService);

  public readonly students = this.studentService.students;
  protected readonly maxDobDate = getLocalTodayIso();
  protected readonly editingStudentId = signal<number | null>(null);
  protected readonly isSubmitting = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly successMessage = signal<string | null>(null);

  protected readonly gradeOptions = [
    'Kindergarten',
    'Grade 1',
    'Grade 2',
    'Grade 3',
    'Grade 4',
    'Grade 5',
    'Grade 6',
    'Grade 7',
    'Grade 8',
    'Grade 9',
    'Grade 10',
    'Grade 11',
    'Grade 12',
  ];

  protected readonly studentForm = this.fb.group({
    fullName: ['', [nonBlankValidator(3, true)]],
    grade: ['', [Validators.required]],
    className: ['', [Validators.required]],
    dateOfBirth: ['', [pastDateValidator]],
    notes: [''],
  });

  public ngOnInit(): void {
    this.studentService.fetchStudents().subscribe(() => {
      if (this.studentService.lastErrorStatus() === 401) {
        this.errorMessage.set(
          this.prefs.lang() === 'ar'
            ? 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.'
            : 'Your session has expired. Please log in again.'
        );
      }
    });
  }

  private resolveHttpError(err: unknown): string {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 401) {
        return this.prefs.lang() === 'ar'
          ? 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مرة أخرى.'
          : 'Your session has expired. Please log in again.';
      }
      if (err.error && typeof err.error === 'object' && 'message' in err.error) {
        return String(err.error.message);
      }
    }
    return this.t().serverConnectionError;
  }

  protected isFieldInvalid(fieldName: string): boolean {
    const control = this.studentForm.get(fieldName);
    return Boolean(control && control.invalid && (control.dirty || control.touched));
  }

  protected onSubmit(): void {
    this.errorMessage.set(null);
    this.successMessage.set(null);

    if (this.studentForm.invalid) {
      this.studentForm.markAllAsTouched();
      this.errorMessage.set(this.t().regGenericError);
      return;
    }

    this.isSubmitting.set(true);
    const formVals = this.studentForm.getRawValue();
    const payload: CreateStudentPayload = {
      fullName: formVals.fullName.trim(),
      grade: formVals.grade.trim(),
      className: formVals.className.trim(),
      dateOfBirth: formVals.dateOfBirth || undefined,
      notes: formVals.notes?.trim() || undefined,
    };

    const editId = this.editingStudentId();
    if (editId !== null) {
      this.studentService.updateStudent(editId, payload).subscribe({
        next: () => {
          this.isSubmitting.set(false);
          this.successMessage.set(this.t().studentUpdatedSuccess);
          this.resetForm();
        },
        error: (err: unknown) => {
          this.isSubmitting.set(false);
          this.errorMessage.set(this.resolveHttpError(err));
        },
      });
    } else {
      this.studentService.addStudent(payload).subscribe({
        next: () => {
          this.isSubmitting.set(false);
          this.successMessage.set(this.t().studentSavedSuccess);
          this.resetForm();
        },
        error: (err: unknown) => {
          this.isSubmitting.set(false);
          this.errorMessage.set(this.resolveHttpError(err));
        },
      });
    }
  }

  protected startEdit(student: StudentItem): void {
    this.editingStudentId.set(student.studentId);
    this.studentForm.setValue({
      fullName: student.fullName,
      grade: student.grade,
      className: student.className,
      dateOfBirth: student.dateOfBirth ? student.dateOfBirth.slice(0, 10) : '',
      notes: student.notes || '',
    });
    this.errorMessage.set(null);
    this.successMessage.set(null);
  }

  protected cancelEdit(): void {
    this.resetForm();
  }

  protected deleteStudent(studentId: number): void {
    this.studentService.deleteStudent(studentId).subscribe({
      next: () => {
        if (this.editingStudentId() === studentId) {
          this.resetForm();
        }
        this.successMessage.set(this.t().studentDeletedSuccess);
      },
      error: (err: unknown) => {
        this.errorMessage.set(this.resolveHttpError(err));
      },
    });
  }

  private resetForm(): void {
    this.editingStudentId.set(null);
    this.studentForm.reset({
      fullName: '',
      grade: '',
      className: '',
      dateOfBirth: '',
      notes: '',
    });
  }
}

