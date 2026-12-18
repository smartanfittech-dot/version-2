import type { NextConfig } from "next";

/**
 * The host the emailed links point at (APP_URL), when it is not localhost -
 * e.g. this machine's LAN address, so an invite can be opened from another
 * device. `next dev` blocks its own scripts and HMR for any origin it was not
 * told about, and the page then renders without its JavaScript: forms fall
 * back to a plain submit and just reload. Development only; ignored in a build.
 */
const appHost = (() => {
  try {
    return new URL(process.env.APP_URL ?? '').hostname;
  } catch {
    return '';
  }
})();

const nextConfig: NextConfig = {
  allowedDevOrigins: appHost && appHost !== 'localhost' ? [appHost] : [],

  experimental: {
    /**
     * Keep a visited dashboard page in the browser for 30 seconds, so going
     * back to it is instant instead of another round of Firestore reads. The
     * server actions call `revalidatePath`, which clears this cache, so an
     * edit still shows at once; only data the mobile app writes can lag by up
     * to this long.
     */
    staleTimes: {
      dynamic: 30,
    },
  },

  /**
   * Version 1 served the doctor sign-in from /sign-in/doctor. The doctor role
   * is called "Admin" now and signs in at /sign-in/admin, but the old paths are
   * kept alive: they are in bookmarks, in saved browser credentials, and in
   * invite emails already sent. Next carries the query string across, so
   * ?redirect= and ?expired= survive.
   */
  async redirects() {
    return [
      {
        source: "/sign-in/doctor",
        destination: "/sign-in/admin",
        permanent: true,
      },
      /*
       * The doctor role is called "Admin" now, and its dashboard moved from
       * /dashboard/doctor to /dashboard/admin. Old links keep working.
       */
      {
        source: "/dashboard/doctor/:path*",
        destination: "/dashboard/admin/:path*",
        permanent: true,
      },
      {
        source: "/doctor",
        destination: "/sign-in/admin",
        permanent: true,
      },
      {
        source: "/admin",
        destination: "/sign-in/admin",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
