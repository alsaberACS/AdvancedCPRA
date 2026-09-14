import { MotionConfig, motion } from "framer-motion";
import {
  ArrowDown,
  ArrowUpRight,
  ChevronRight,
  Database,
  Dna,
  Microscope,
  Network,
  SlidersHorizontal,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "wouter";

const reveal = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.2 },
  transition: { duration: 0.75, ease: [0.22, 1, 0.36, 1] as [number, number, number, number] },
};

// Default population weights of the M2 calculator (see Project7.tsx ethnicWeights).
const populations = [
  ["Kuwaiti", "40%", "w₁"],
  ["Other Arab", "30%", "w₂"],
  ["South Asian", "20%", "w₃"],
  ["Southeast Asian", "8%", "w₄"],
  ["Other", "2%", "w₅"],
];

const loci = ["A", "B", "Bw", "C", "DRB1", "DQB1", "DQA1", "DPB1", "DPA1", "DR51", "DR52", "DR53"];

const highlights = [
  ["12", "HLA loci"],
  ["05", "Population groups"],
  ["M2", "Hardy–Weinberg model"],
  ["UNOS", "Aligned antigen list"],
];

const mono = "font-['IBM_Plex_Mono']";
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#08766d]";
const serif = "font-['Libre_Baskerville']";

// Soft edges so the specimen renders melt into the white ground instead of sitting in boxes.
const radialFade =
  "[-webkit-mask-image:radial-gradient(ellipse_55%_60%_at_55%_50%,black_30%,transparent_72%)] [mask-image:radial-gradient(ellipse_55%_60%_at_55%_50%,black_30%,transparent_72%)]";
const bottomFade =
  "[-webkit-mask-image:linear-gradient(to_bottom,black_55%,transparent_100%)] [mask-image:linear-gradient(to_bottom,black_55%,transparent_100%)]";
const rightFade =
  "[-webkit-mask-image:linear-gradient(to_right,black_35%,transparent_100%)] [mask-image:linear-gradient(to_right,black_35%,transparent_100%)]";

function Eyebrow({ children, light = false }: { children: ReactNode; light?: boolean }) {
  const tone = light ? "text-[#83d4c8]" : "text-[#08766d]";
  const rule = light ? "bg-[#83d4c8]" : "bg-[#08766d]";
  return (
    <p className={`mb-5 flex items-center gap-3 ${mono} text-[10px] font-semibold uppercase tracking-[0.2em] ${tone}`}>
      <span className={`h-px w-7 ${rule}`} />
      {children}
    </p>
  );
}

export default function Landing() {
  return (
    <MotionConfig reducedMotion="user">
    <main className="overflow-hidden bg-white font-['DM_Sans'] text-[#172d35]">
      <header className="relative z-20 mx-auto flex max-w-[1440px] items-center justify-between px-5 py-5 md:px-10 md:py-7">
        <a href="#top" className={`flex items-center gap-3 ${focusRing}`} aria-label="Advanced CPRA Computational Platform home">
          <span className="grid h-10 w-10 place-items-center rounded-full border border-[#0a766c]/40 text-[#08766d]">
            <Dna size={21} strokeWidth={1.4} />
          </span>
          <span className="leading-tight">
            <strong className={`block ${mono} text-[11px] tracking-[0.13em]`}>ADVANCED CPRA</strong>
            <span className="hidden text-[10px] tracking-[0.08em] text-[#607078] sm:block">KUWAIT TRANSPLANT PROGRAM</span>
          </span>
        </a>
        <nav className={`hidden items-center gap-7 ${mono} text-[10px] uppercase tracking-[0.14em] text-[#53676d] md:flex`}>
          <a href="#method" className={`transition-colors hover:text-[#08766d] ${focusRing}`}>Method</a>
          <a href="#coverage" className={`transition-colors hover:text-[#08766d] ${focusRing}`}>Coverage</a>
          <a href="#team" className={`transition-colors hover:text-[#08766d] ${focusRing}`}>People</a>
        </nav>
        <Link
          href="/calculator"
          className={`group flex shrink-0 items-center gap-2 whitespace-nowrap border border-[#08766d] bg-[#08766d] px-4 py-2.5 ${mono} text-[10px] font-semibold uppercase tracking-[0.13em] text-white transition-colors hover:bg-[#075c55] ${focusRing}`}
        >
          Open calculator
          <ArrowUpRight size={13} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
        </Link>
      </header>

      {/* Hero */}
      <section id="top" className="relative mx-auto min-h-[740px] max-w-[1440px] px-5 pb-20 pt-16 md:px-10 md:pt-28">
        <div className="absolute inset-x-0 top-10 h-[420px] bg-[radial-gradient(ellipse_at_70%_45%,rgba(191,225,220,.62),transparent_52%)]" />
        <motion.div
          initial={{ opacity: 0, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 1.3 }}
          className="pointer-events-none absolute right-[-40%] top-36 h-[380px] w-[720px] max-w-none md:right-[-9%] md:top-16 md:h-[520px] md:w-[900px]"
        >
          <img
            src="/landing/helix-ribbon-white.webp"
            alt=""
            className={`h-full w-full object-cover opacity-45 mix-blend-multiply md:opacity-75 ${radialFade}`}
          />
        </motion.div>

        <div className="relative max-w-5xl">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65 }}
            className={`mb-8 flex items-center gap-3 ${mono} text-[10px] font-semibold uppercase tracking-[0.2em] text-[#08766d]`}
          >
            <span className="h-2 w-2 rounded-full bg-[#e24c32]" /> A Kuwait-specific reference instrument
          </motion.div>
          <motion.h1
            initial={{ opacity: 0, y: 32 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 0.1 }}
            className={`max-w-5xl ${serif} text-[clamp(3rem,7.1vw,7rem)] leading-[0.98] tracking-[-0.065em] text-[#17353b]`}
          >
            The population
            <br />
            is part of the <em className="font-normal text-[#08766d]">answer.</em>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.22 }}
            className="mt-8 max-w-xl text-lg leading-8 text-[#4c6268] md:text-xl"
          >
            Calculated Panel Reactive Antibody, recalibrated to the donor genetics of Kuwait.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.34 }}
            className="mt-10 flex flex-wrap items-center gap-5"
          >
            <Link
              href="/calculator"
              className={`group flex items-center gap-3 bg-[#c53a21] px-6 py-4 ${mono} text-[11px] font-semibold uppercase tracking-[0.14em] text-white transition-transform hover:-translate-y-1 ${focusRing}`}
            >
              Calculate CPRA <ArrowUpRight size={16} />
            </Link>
            <a
              href="#method"
              className={`flex items-center gap-2 ${mono} text-[11px] font-semibold uppercase tracking-[0.14em] text-[#08766d] ${focusRing}`}
            >
              See the method <ChevronRight size={15} />
            </a>
          </motion.div>
        </div>

        <div className={`absolute bottom-7 left-5 hidden items-center gap-3 ${mono} text-[10px] uppercase tracking-[0.17em] text-[#5b6b72] md:left-10 md:flex`}>
          <ArrowDown size={15} /> Scroll to examine
        </div>
        <div className="relative ml-auto mt-14 max-w-[410px] border-l border-[#08766d]/50 pl-5 md:mt-2">
          <p className={`${serif} text-xl leading-relaxed text-[#345159]`}>
            “A patient’s compatibility should be measured against the population they are actually waiting in.”
          </p>
          <p className={`mt-3 ${mono} text-[10px] uppercase tracking-[0.15em] text-[#08766d]`}>Calculated Panel Reactive Antibody</p>
        </div>
      </section>

      {/* Key facts band */}
      <section className="border-y border-[#d7e4df] bg-[#f1f7f4]">
        <div className="mx-auto grid max-w-[1440px] grid-cols-2 px-5 md:grid-cols-4 md:px-10">
          {highlights.map(([number, label], i) => (
            <div
              key={label}
              className={`py-7 text-center md:py-9 ${i % 2 === 1 ? "border-l border-[#cfe0da]" : ""} ${i >= 2 ? "border-t border-[#cfe0da] md:border-t-0 md:border-l" : ""}`}
            >
              <b className={`block ${serif} text-3xl text-[#08766d]`}>{number}</b>
              <span className={`mt-1 block ${mono} text-[9px] uppercase tracking-[0.14em] text-[#56696e]`}>{label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Why the reference population matters */}
      <section className="relative mx-auto max-w-[1440px] px-5 py-24 md:px-10 md:py-36">
        <motion.div {...reveal} className="max-w-2xl">
          <Eyebrow>The reference matters</Eyebrow>
          <h2 className={`${serif} text-4xl leading-[1.1] tracking-[-0.045em] md:text-6xl`}>
            Same unacceptable antigens.
            <br />
            <em className="font-normal text-[#e24c32]">A more relevant denominator.</em>
          </h2>
        </motion.div>
        <div className="mt-16 grid items-center gap-10 lg:grid-cols-[.85fr_1.15fr]">
          <motion.div {...reveal} className="max-w-md">
            <p className="text-lg leading-8 text-[#50666c]">
              The widely used UNOS calculator is built on United States donor frequencies. This instrument accepts the same
              antigen inputs, then computes against a donor pool patterned after Kuwait National Registry data.
            </p>
            <p className="mt-5 border-l-2 border-[#c53a21] pl-4 text-sm leading-6 text-[#50666c]">
              For transplant decisions in Kuwait and the Gulf, genetic context is not a footnote. It is the calculation.
            </p>
          </motion.div>
          <motion.figure {...reveal} className="relative min-h-[360px] overflow-hidden bg-[#e7f0ee] md:min-h-[450px]">
            <img
              loading="lazy"
              src="/landing/antigen-sphere-network.webp"
              alt="Networked antigen specimen"
              className="absolute inset-0 h-full w-full object-cover object-right"
            />
            <figcaption className={`absolute bottom-0 left-0 max-w-[270px] bg-white p-5 ${mono} text-[10px] leading-5 uppercase tracking-[0.12em] text-[#35565b]`}>
              A local donor-frequency model changes the probability landscape.
            </figcaption>
          </motion.figure>
        </div>
      </section>

      {/* Method M2 */}
      <section id="method" className="relative overflow-hidden bg-[#17353b] px-5 py-24 text-[#f8f6ee] md:px-10 md:py-36">
        <img
          loading="lazy"
          src="/landing/helix-dark-closeup.webp"
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-25 mix-blend-screen"
        />
        <div className="relative mx-auto max-w-[1240px]">
          <motion.div {...reveal}>
            <Eyebrow light>Method M2</Eyebrow>
            <div className="grid gap-10 lg:grid-cols-[.8fr_1.2fr]">
              <h2 className={`${serif} text-4xl leading-tight tracking-[-0.04em] md:text-6xl`}>
                Hardy–Weinberg,
                <br />
                <em className="font-normal text-[#83d4c8]">with the population in view.</em>
              </h2>
              <div className="border-l border-[#83d4c8]/45 pl-6 text-lg leading-8 text-[#d1dfdc]">
                M2 applies ethnic weighting across population groups and HLA loci. Results are visible per group and as a
                combined CPRA: a transparent model for examining what shifts the result.
              </div>
            </div>
          </motion.div>
          <motion.div {...reveal} className="relative mt-16 overflow-hidden border border-white/20 bg-[#0d272c]/80 p-6 md:p-10">
            <div className="scan-line pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-[#83d4c8]/10 to-transparent" />
            <p className={`${mono} text-[10px] uppercase tracking-[0.18em] text-[#83d4c8]`}>Computational expression</p>
            <p className={`mt-6 overflow-x-auto ${mono} text-lg leading-9 text-white md:text-2xl`}>
              CPRA = Σ<sub>e</sub> w<sub>e</sub> × (1 − Π<sub>L</sub> (1 − Σ p<sub>e,L,u</sub>)²)
            </p>
            <p className="mt-5 max-w-2xl text-sm leading-6 text-[#b8cfca]">
              For each population group e with weight w<sub>e</sub>, across each HLA locus L, using the summed frequencies p
              of the patient’s unacceptable antigens u.
            </p>
          </motion.div>
        </div>
      </section>

      {/* Loci coverage */}
      <section id="coverage" className="relative mx-auto max-w-[1440px] px-5 py-24 md:px-10 md:py-36">
        <img
          loading="lazy"
          src="/landing/helix-mesh-vertical-cutout.webp"
          alt=""
          className={`specimen-drift pointer-events-none absolute -right-24 top-10 hidden h-[760px] opacity-25 mix-blend-multiply lg:block ${bottomFade}`}
        />
        <motion.div {...reveal} className="max-w-2xl">
          <Eyebrow>Input, without translation</Eyebrow>
          <h2 className={`${serif} text-4xl leading-[1.1] tracking-[-0.045em] md:text-6xl`}>
            Designed for the list
            <br />
            you already know.
          </h2>
          <p className="mt-7 max-w-xl text-lg leading-8 text-[#50666c]">
            Antigen input options match the OPTN/UNOS CPRA calculator’s unacceptable-antigen list. Entries transfer
            directly; the reference population does not.
          </p>
        </motion.div>
        <motion.div {...reveal} className="mt-14 max-w-3xl border-t border-[#b9d3cc]">
          <div className={`grid grid-cols-2 border-b border-[#b9d3cc] py-5 ${mono} text-[10px] uppercase tracking-[0.15em] text-[#557076]`}>
            <span>Covered HLA loci</span>
            <span className="text-right">12 loci</span>
          </div>
          <div className="flex flex-wrap gap-2 py-7">
            {loci.map((locus) => (
              <span key={locus} className={`border border-[#9fc4ba] px-4 py-2 ${mono} text-xs font-medium text-[#08766d]`}>
                {locus}
              </span>
            ))}
          </div>
        </motion.div>
      </section>

      {/* Population weighting */}
      <section className="bg-[#eef6f3] px-5 py-24 md:px-10 md:py-36">
        <div className="mx-auto grid max-w-[1240px] items-center gap-12 lg:grid-cols-[1fr_.85fr]">
          <motion.div {...reveal} className="relative min-h-[440px]">
            <div className="absolute inset-0 border border-[#bad5cd]" />
            <img
              loading="lazy"
              src="/landing/immune-cell-color-cutout.webp"
              alt="Iridescent immune cell specimen"
              className="absolute -bottom-12 -left-8 h-[490px] max-w-none object-contain md:left-4"
            />
            <span className={`absolute left-5 top-5 ${mono} text-[9px] uppercase tracking-[0.16em] text-[#08766d]`}>
              Specimen / donor pool composition
            </span>
          </motion.div>
          <motion.div {...reveal}>
            <Eyebrow>Adjustable by design</Eyebrow>
            <h2 className={`${serif} text-4xl leading-tight tracking-[-0.04em]`}>
              See the combined result.
              <br />
              Then <em className="font-normal text-[#e24c32]">interrogate it.</em>
            </h2>
            <div className="mt-9 space-y-3">
              {populations.map(([name, weight, symbol]) => (
                <div
                  key={name}
                  className={`grid grid-cols-[1fr_auto_auto] items-center gap-4 border-b border-[#c5ddd6] pb-3 ${mono} text-[11px]`}
                >
                  <span>{name}</span>
                  <span className="text-[#08766d]">{symbol}</span>
                  <strong className="font-medium text-[#c53a21]">{weight}</strong>
                </div>
              ))}
            </div>
            <p className="mt-6 text-sm leading-6 text-[#5a7275]">
              Default weights reflect Kuwait’s donor pool and can be adjusted. Every calculation reports both group-level
              and combined results.
            </p>
          </motion.div>
        </div>
      </section>

      {/* Platform views */}
      <section className="mx-auto max-w-[1440px] px-5 py-24 md:px-10 md:py-36">
        <motion.div {...reveal} className="flex flex-col justify-between gap-8 md:flex-row md:items-end">
          <div>
            <Eyebrow>One platform, four views</Eyebrow>
            <h2 className={`${serif} text-4xl tracking-[-0.045em] md:text-6xl`}>
              Made for the work
              <br />
              around the number.
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-6 text-[#597075]">
            A research instrument needs its evidence close at hand—not hidden behind the result.
          </p>
        </motion.div>
        <div className="mt-14 grid gap-px bg-[#c8ddd7] md:grid-cols-2">
          <Feature icon={<SlidersHorizontal />} title="Calculator" text="Unacceptable antigens in, local CPRA results out." />
          <Feature icon={<Database />} title="Data view" text="Local HLA frequency tables, open for inspection." />
          <Feature icon={<Microscope />} title="Methodology" text="A clear explainer for M2 and its assumptions." />
          <Feature icon={<Network />} title="Patient results" text="Cohort analytics for clinical research and review." />
        </div>
      </section>

      {/* People */}
      <section id="team" className="relative overflow-hidden border-t border-[#e3ede9] bg-white px-5 py-24 md:px-10 md:py-32">
        <img
          loading="lazy"
          src="/landing/molecular-network-white.webp"
          alt=""
          className={`pointer-events-none absolute left-0 top-0 hidden h-full w-[58%] object-cover opacity-60 mix-blend-multiply lg:block ${rightFade}`}
        />
        <motion.div {...reveal} className="relative mx-auto max-w-[1240px]">
          <Eyebrow>Built in Kuwait, for Kuwait</Eyebrow>
          <div className="grid gap-12 lg:grid-cols-2">
            <h2 className={`${serif} text-4xl leading-tight tracking-[-0.045em] md:text-6xl`}>
              A shared reference for an exacting clinical decision.
            </h2>
            <div className="space-y-7 border-l border-[#08766d]/40 pl-6">
              <div>
                <p className={`${mono} text-[10px] uppercase tracking-[0.15em] text-[#08766d]`}>Principal Investigator</p>
                <p className="mt-2 text-xl">
                  Dr. Nada Al-Shatti <span className="text-sm text-[#61767a]">— Lead Researcher</span>
                </p>
              </div>
              <div>
                <p className={`${mono} text-[10px] uppercase tracking-[0.15em] text-[#08766d]`}>Co-Principal Investigator</p>
                <p className="mt-2 text-xl">Dr. Ahmad Alsaber</p>
              </div>
              <div className={`pt-2 ${mono} text-[10px] leading-6 uppercase tracking-[0.12em] text-[#526b6f]`}>
                Kuwait Transplant Program
                <br />
                Ministry of Health — Kuwait
                <br />
                Methodological partner: ASIA Consulting &amp; Training
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      <footer className="bg-[#17353b] px-5 py-16 text-[#f8f6ee] md:px-10">
        <div className="mx-auto flex max-w-[1240px] flex-col justify-between gap-10 md:flex-row md:items-end">
          <div>
            <div className="flex items-center gap-3">
              <Dna size={24} className="text-[#83d4c8]" />
              <span className={`${mono} text-[11px] tracking-[0.16em]`}>ADVANCED CPRA</span>
            </div>
            <p className="mt-5 max-w-sm text-sm leading-6 text-[#c7d9d5]">
              Calculated Panel Reactive Antibody for the Kuwait Transplant Program.
            </p>
          </div>
          <Link
            href="/calculator"
            className={`group flex w-fit items-center gap-4 border border-[#83d4c8] px-6 py-4 ${mono} text-[11px] font-semibold uppercase tracking-[0.14em] text-white transition-colors hover:bg-[#83d4c8] hover:text-[#17353b] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#83d4c8]`}
          >
            Open the calculator <ArrowUpRight size={16} />
          </Link>
        </div>
      </footer>
    </main>
    </MotionConfig>
  );
}

function Feature({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <div className="bg-white p-7 transition-colors hover:bg-[#e6f2ed] md:p-9">
      <span className="mb-10 block text-[#08766d]">{icon}</span>
      <h3 className={`${serif} text-2xl`}>{title}</h3>
      <p className="mt-3 max-w-xs text-sm leading-6 text-[#5a7275]">{text}</p>
    </div>
  );
}
