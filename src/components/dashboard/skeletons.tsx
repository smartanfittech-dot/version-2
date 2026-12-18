/**
 * Smartan Rehab - Loading skeletons
 *
 * One placeholder per dashboard page, each shaped like the page it stands in
 * for, so the layout does not jump when the real content streams in. The
 * `loading.tsx` beside each route renders one of these while the server reads
 * Firestore.
 *
 * Server components on purpose: a loading boundary must paint before any
 * client JavaScript arrives, so nothing here may need it.
 */

/** The base block. Every skeleton below is built from it. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton-shimmer rounded ${className}`} />;
}

/** Title, description and an optional primary button, like `PageHeader`. */
function HeaderSkeleton({ action = false }: { action?: boolean }) {
  return (
    <div className="-mx-4 -mt-6 mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-sr-line bg-white px-4 py-4 sm:-mx-6 sm:px-6">
      <div className="space-y-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-72 max-w-[80vw]" />
      </div>
      {action && <Skeleton className="h-10 w-44 rounded-lg" />}
    </div>
  );
}

/** A white card with a title bar, like `Panel`. */
function PanelSkeleton({
  search = false,
  children,
}: {
  search?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-white rounded-[14px] border border-[#e6efe9] overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-[1.15rem] py-4 border-b border-[#e6efe9]">
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-5 w-5 rounded-md" />
          <Skeleton className="h-4 w-36" />
        </div>
        {search && <Skeleton className="h-8 w-52 rounded-lg" />}
      </div>
      {children}
    </section>
  );
}

/** Table rows. `avatar` puts an initials circle in the first column. */
function TableRowsSkeleton({
  columns,
  rows = 6,
  avatar = false,
  thumb = false,
}: {
  columns: number;
  rows?: number;
  avatar?: boolean;
  thumb?: boolean;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b border-[#e6efe9]">
            {Array.from({ length: columns }, (_, i) => (
              <th key={i} className="px-4 py-3 text-left">
                <Skeleton className="h-3 w-16" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, r) => (
            <tr key={r} className="border-b border-gray-50 last:border-0">
              {Array.from({ length: columns }, (_, c) => (
                <td key={c} className="px-4 py-3.5">
                  {c === 0 && thumb ? (
                    <Skeleton className="h-10 w-10 rounded-lg" />
                  ) : c === 0 && avatar ? (
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-9 w-9 rounded-full shrink-0" />
                      <Skeleton className="h-4 w-28" />
                    </div>
                  ) : (
                    <Skeleton className="h-4 w-full max-w-[120px]" />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- Pages ---------- */

/** Any page without a skeleton of its own: a header and one table. */
export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <HeaderSkeleton />
      <PanelSkeleton search>
        <TableRowsSkeleton columns={5} />
      </PanelSkeleton>
    </div>
  );
}

/**
 * A `PageHeader` over a searchable `DataTable` - the patients, physios and
 * exercise pages.
 */
export function ListPageSkeleton({
  columns,
  action = false,
  avatar = true,
  thumb = false,
  children,
}: {
  columns: number;
  action?: boolean;
  avatar?: boolean;
  thumb?: boolean;
  /** Anything the page renders under the table, e.g. pending invitations. */
  children?: React.ReactNode;
}) {
  return (
    <div aria-busy="true" aria-label="Loading">
      <HeaderSkeleton action={action} />
      <PanelSkeleton search>
        <TableRowsSkeleton columns={columns} avatar={avatar} thumb={thumb} />
      </PanelSkeleton>
      {children}
    </div>
  );
}

/** The physiotherapists page: the table, then the pending invitations panel. */
export function PhysiosSkeleton() {
  return (
    <ListPageSkeleton columns={8} action>
      <div className="mt-6">
        <PanelSkeleton>
          <div className="grid gap-2.5 p-[1.15rem]">
            {Array.from({ length: 2 }, (_, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-3 border border-sr-line rounded-lg px-3 py-2.5"
              >
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-52" />
                </div>
                <Skeleton className="h-8 w-24 rounded-lg" />
              </div>
            ))}
          </div>
        </PanelSkeleton>
      </div>
    </ListPageSkeleton>
  );
}

/** The physio's "Today": one list of the patients who need them. */
export function TodaySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <HeaderSkeleton action />
      <div className="rounded-xl border border-sr-line bg-white">
        <div className="px-4 pb-3 pt-4">
          <Skeleton className="h-4 w-52" />
        </div>
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 border-t border-sr-line px-4 py-3">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <div className="w-56 space-y-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-20" />
            </div>
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-8 w-24 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The doctor's home. */
export function OverviewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <HeaderSkeleton />
      <div className="grid gap-4">
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[1.6fr_1fr]">
          <div className="grid gap-4">
            <div className="rounded-xl border border-sr-line bg-white">
              <div className="px-4 pb-2 pt-4">
                <Skeleton className="h-4 w-52" />
              </div>
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="flex items-center gap-3 border-t border-sr-line px-4 py-3">
                  <Skeleton className="h-8 w-8 rounded-lg" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-64 max-w-full" />
                  </div>
                  <Skeleton className="h-6 w-24 rounded-full" />
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-sr-line bg-white">
              <div className="px-4 pb-2 pt-4">
                <Skeleton className="h-4 w-36" />
              </div>
              <TableRowsSkeleton columns={4} rows={4} avatar />
            </div>
          </div>

          <div className="grid gap-4">
            <div className="rounded-xl border border-sr-line bg-white p-4">
              <Skeleton className="h-4 w-32" />
              <div className="mt-3 grid grid-cols-2 gap-3">
                {Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className="space-y-2 rounded-xl border border-sr-line bg-sr-shelf p-3.5">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-7 w-12" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Program templates: stat cards, the exercise library, and template cards. */
export function TemplatesSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-80 max-w-[80vw]" />
        </div>
        <Skeleton className="h-11 w-44 rounded-lg" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div
            key={i}
            className="bg-white rounded-xl px-4 py-3.5 shadow-sm border border-sr-line flex items-center gap-3"
          >
            <Skeleton className="h-11 w-11 rounded-xl shrink-0" />
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-6 w-10" />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        <LibrarySidebarSkeleton className="lg:col-span-3 xl:col-span-2" />

        <div className="lg:col-span-9 xl:col-span-10 space-y-4">
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-9 w-24 rounded-lg" />
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="bg-white rounded-xl border border-sr-line shadow-sm p-4 space-y-3">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-2/3" />
                <div className="flex gap-2 pt-2">
                  <Skeleton className="h-6 w-16 rounded-full" />
                  <Skeleton className="h-6 w-16 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Search box, filter and a list of exercises - the templates page's sidebar. */
function LibrarySidebarSkeleton({ className = '' }: { className?: string }) {
  return (
    <div className={`bg-white rounded-xl shadow-sm border border-sr-line p-4 h-fit ${className}`}>
      <Skeleton className="h-5 w-32 mb-4" />
      <Skeleton className="h-9 w-full rounded-lg mb-3" />
      <Skeleton className="h-9 w-full rounded-lg mb-4" />
      <div className="space-y-2">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="flex items-center gap-2">
            <Skeleton className="h-9 w-9 rounded-md shrink-0" />
            <Skeleton className="h-3.5 flex-1" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The program planner: patients and library on the left, the week beside them. */
export function RehabProgramSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <HeaderSkeleton />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="space-y-2 rounded-xl border border-sr-line bg-white p-3">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-8 w-full rounded-lg" />
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-2 py-1">
              <Skeleton className="h-7 w-7 rounded-lg" />
              <div className="flex-1 space-y-1">
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            </div>
          ))}
        </div>
        <div className="rounded-xl border border-sr-line bg-white p-4">
          <Skeleton className="mb-3 h-4 w-28" />
          <div className="grid grid-cols-7 gap-2">
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="space-y-2 rounded-lg border border-sr-line bg-sr-shelf p-2">
                <Skeleton className="h-4 w-12" />
                <Skeleton className="h-14 w-full rounded-lg" />
                <Skeleton className="h-14 w-full rounded-lg" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Session analysis: header counts, the filter bar, and the sessions table. */
export function SessionsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-36" />
          <Skeleton className="h-4 w-72 max-w-[80vw]" />
        </div>
        <div className="flex items-center gap-6">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex flex-col items-end gap-1.5">
              <Skeleton className="h-7 w-10" />
              <Skeleton className="h-3 w-20" />
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-sr-line p-4">
        <div className="flex items-center gap-3 flex-wrap">
          <Skeleton className="h-9 w-40 rounded-lg" />
          <Skeleton className="h-9 w-56 rounded-lg" />
          <Skeleton className="h-9 w-36 rounded-lg" />
          <Skeleton className="h-9 w-36 rounded-lg" />
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-sr-line overflow-hidden">
        <TableRowsSkeleton columns={6} rows={8} avatar />
      </div>
    </div>
  );
}

/** Join requests: the waiting list beside the code and how-it-works cards. */
export function JoinRequestsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <HeaderSkeleton />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1.55fr_1fr]">
        <div className="rounded-xl border border-sr-line bg-white">
          <div className="px-4 pb-2 pt-4">
            <Skeleton className="h-4 w-32" />
          </div>
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 border-t border-sr-line px-4 py-3.5">
              <Skeleton className="h-10 w-10 rounded-lg" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-56" />
              </div>
              <Skeleton className="h-9 w-20 rounded-lg" />
              <Skeleton className="h-9 w-20 rounded-lg" />
            </div>
          ))}
        </div>
        <div className="grid gap-4">
          <div className="space-y-3 rounded-xl border border-sr-line bg-white p-4">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="mx-auto h-9 w-52" />
            <Skeleton className="mx-auto h-3 w-64" />
          </div>
          <div className="space-y-3 rounded-xl border border-sr-line bg-white p-4">
            <Skeleton className="h-4 w-44" />
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-8 w-full" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
