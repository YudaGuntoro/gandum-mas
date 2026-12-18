"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Request = { message: string; resolve: (confirmed: boolean) => void };
const eventName = "app-confirmation";
export function confirmAction(message: string): Promise<boolean> {
  return new Promise(resolve => window.dispatchEvent(new CustomEvent<Request>(eventName, { detail: { message, resolve } })));
}
export function ConfirmationHost() {
  const [request, setRequest] = useState<Request | null>(null);
  const current = useRef<Request | null>(null);
  useEffect(() => {
    const show = (event: Event) => { current.current?.resolve(false); current.current = (event as CustomEvent<Request>).detail; setRequest(current.current); };
    window.addEventListener(eventName, show);
    return () => { window.removeEventListener(eventName, show); current.current?.resolve(false); current.current = null; };
  }, []);
  useEffect(() => {
    if (!request) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopImmediatePropagation(); current.current?.resolve(false); current.current = null; setRequest(null); } };
    document.addEventListener("keydown", escape, true);
    return () => document.removeEventListener("keydown", escape, true);
  }, [request]);
  if (!request) return null;
  const close = (result: boolean) => { current.current?.resolve(result); current.current = null; setRequest(null); };
  const isDelete = /^delete/i.test(request.message);
  return createPortal(<div className="fixed inset-0 z-[100000] flex items-center justify-center bg-gray-900/40 p-4 backdrop-blur-sm" role="presentation" onClick={() => close(false)}><div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message" onClick={event => event.stopPropagation()} className="relative w-full max-w-lg rounded-3xl bg-white p-6 shadow-theme-xl dark:bg-gray-900 sm:p-7"><button type="button" autoFocus aria-label="Close confirmation" onClick={() => close(false)} className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-gray-100 text-gray-500 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700"><span aria-hidden="true" className="text-2xl leading-none">&times;</span></button><div className="flex items-start gap-4 pr-10"><div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-[6px] border-error-100 bg-error-50 text-error-600 dark:border-error-900/50 dark:bg-error-950"><svg aria-hidden="true" className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 9v4m0 3h.01"/></svg></div><div className="min-w-0 flex-1"><h2 id="confirm-title" className="text-lg font-semibold text-gray-900 dark:text-white">{isDelete ? "Confirm deletion" : "Confirm action"}</h2><p id="confirm-message" className="mt-2 text-sm leading-6 text-gray-600 dark:text-gray-400">{request.message}</p><div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => close(true)} className="rounded-lg bg-error-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-error-700">{isDelete ? "Delete" : "Continue"}</button></div></div></div></div></div>, document.body);
}
