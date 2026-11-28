import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { SubscriptionConfirmation } from './subscription-confirmation';
import { SubscriptionService } from '../services/subscription.service';

describe('SubscriptionConfirmation', () => {
  let subscriptionService: SubscriptionService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [SubscriptionConfirmation],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        SubscriptionService,
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of({
              get: (key: string) => (key === 'reference' ? 'SUB 2026 12345' : null),
            }),
          },
        },
      ],
    }).compileComponents();

    subscriptionService = TestBed.inject(SubscriptionService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should create the SubscriptionConfirmation component', () => {
    const fixture = TestBed.createComponent(SubscriptionConfirmation);
    const component = fixture.componentInstance;
    expect(component).toBeTruthy();
  });

  it('should display subscription details when reference matches', () => {
    const httpTesting = TestBed.inject(HttpTestingController);

    subscriptionService.createSubscription({
      studentId: 1,
      studentName: 'Zaid Student',
      studentGrade: 'Grade 7',
      routeId: 1,
      routeNumber: 'R101',
      routeName: 'North Amman Route',
      stopId: 101,
      stopName: 'Abu Nseir Circle',
      pickupTime: '6:45 AM',
      dropoffTime: '2:45 PM',
      transportType: 'RoundTrip',
      fee: 300,
    }).subscribe();

    const request = httpTesting.expectOne('/api/subscriptions');

    expect(request.request.method).toBe('POST');

    expect(request.request.body).toEqual({
      studentId: 1,
      routeId: 1,
      stopId: 101,
      transportType: 'RoundTrip',
      tripDirection: 'Both',
    });

    expect(subscriptionService.subscriptions()).toHaveLength(0);

    request.flush({
      subscriptionId: 12345,
      referenceNumber: 'SUB 2026 12345',
      tripDirection: 'Both',
      fee: 300,
      status: 'Pending',
    }, {
      status: 201,
      statusText: 'Created',
    });

    expect(subscriptionService.subscriptions()).toHaveLength(1);

    const fixture = TestBed.createComponent(SubscriptionConfirmation);
    const component = fixture.componentInstance;

    component.ngOnInit();

    expect(component.subscription()?.referenceNumber)
      .toBe('SUB 2026 12345');

    expect(component.subscription()?.subscriptionId).toBe(12345);
    expect(component.subscription()?.studentName).toBe('Zaid Student');
    expect(component.subscription()?.fee).toBe(300);
    expect(component.subscription()?.status).toBe('Pending');

    httpTesting.verify();
  });

  it('should trigger window.print when printReceipt is called', () => {
    const fixture = TestBed.createComponent(SubscriptionConfirmation);
    const component = fixture.componentInstance;
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    component['printReceipt']();

    expect(printSpy).toHaveBeenCalled();
  });
});

