import basicAuth from "express-basic-auth";
export function adminAuth(user, pass) {
    return basicAuth({
        users: { [user]: pass },
        challenge: true,
        realm: "ebay-alerts-admin"
    });
}
