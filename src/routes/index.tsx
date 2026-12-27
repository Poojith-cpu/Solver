import { createFileRoute } from "@tanstack/react-router";
import { SolverApp } from "@/components/solver/solver-app";

export const Route = createFileRoute("/")({ component: SolverApp });
