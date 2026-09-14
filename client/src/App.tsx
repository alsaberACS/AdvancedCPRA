import { lazy, Suspense } from "react";
import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";

// Route-level code splitting: landing visitors don't download the calculator bundle and vice versa.
const Landing = lazy(() => import("@/pages/Landing"));
const Project7Page = lazy(() => import("@/pages/Project7"));

function Router() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" aria-busy="true" />}>
      <Switch>
        <Route path="/" component={Landing} />
        <Route path="/calculator" component={Project7Page} />
        <Route path="/project7" component={Project7Page} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
