import React from 'react';

export const DashboardSkeleton: React.FC = () => (
  <div className="p-4 md:p-6 space-y-6 max-w-[1440px] mx-auto" aria-busy="true" aria-label="Loading dashboard">
    <div className="flex flex-wrap justify-between gap-4">
      <div className="space-y-2">
        <div className="skeleton h-7 w-72" />
        <div className="skeleton h-3.5 w-96 max-w-full" />
      </div>
      <div className="flex gap-2">
        <div className="skeleton h-9 w-48" />
        <div className="skeleton h-9 w-28" />
      </div>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="card p-5 space-y-3">
          <div className="skeleton h-3.5 w-28" />
          <div className="skeleton h-8 w-36" />
          <div className="skeleton h-3 w-44" />
        </div>
      ))}
    </div>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton h-16 w-full rounded-xl" />
      ))}
    </div>
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      <div className="xl:col-span-8 card p-5">
        <div className="skeleton h-5 w-64 mb-4" />
        <div className="skeleton h-[330px] w-full" />
      </div>
      <div className="xl:col-span-4 card p-5 space-y-3">
        <div className="skeleton h-5 w-48" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-20 w-full rounded-xl" />
        ))}
      </div>
    </div>
  </div>
);

export const AnalyticsSkeleton: React.FC = () => (
  <div className="space-y-5" aria-busy="true" aria-label="Loading analytics tab">
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <div className="card p-5 space-y-3">
        <div className="skeleton h-4 w-56" />
        <div className="skeleton h-[260px] w-full" />
      </div>
      <div className="card p-5 space-y-3">
        <div className="skeleton h-4 w-56" />
        <div className="skeleton h-[260px] w-full" />
      </div>
    </div>
    <div className="card p-5 space-y-3">
      <div className="skeleton h-4 w-64" />
      <div className="skeleton h-40 w-full" />
    </div>
  </div>
);

export const TableSkeleton: React.FC<{ rows?: number }> = ({ rows = 6 }) => (
  <div className="p-4 space-y-2.5" aria-busy="true">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="skeleton h-10 w-full" />
    ))}
  </div>
);
