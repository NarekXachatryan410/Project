import { Navigate } from "react-router-dom";
import type { ReactNode } from "react";

export function PublicRoute({ children }: { children: ReactNode }) {
    const token = localStorage.getItem("token")

    if(token) {
        return <Navigate to="/profile" replace/>
    }
    return children
}