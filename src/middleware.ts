import { withAuth } from "next-auth/middleware";
import { getAuthSecret } from "@/lib/env";

export default withAuth({
  secret: getAuthSecret(),
  pages: {
    signIn: "/login",
  },
  callbacks: {
    authorized({ req, token }) {
      if (!token) return false;
      if (req.nextUrl.pathname.startsWith("/admin")) {
        return token.role === "ADMIN";
      }
      return true;
    },
  },
});

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/copilot/:path*",
    "/career/:path*",
    "/tests/:path*",
    "/interview/:path*",
    "/resume/:path*",
    "/companies/:path*",
    "/profile/:path*",
    "/admin/:path*",
  ],
};
