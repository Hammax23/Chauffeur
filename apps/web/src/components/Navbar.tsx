"use client";
import Link from "next/link";
import Image from "next/image";
import { Phone, Menu, X, ChevronRight } from 'lucide-react';
import { useState, useEffect } from 'react';
import ServicesNavDropdown from "@/components/ServicesNavDropdown";
import AirportsNavDropdown from "@/components/AirportsNavDropdown";
import { SeoBodySlot } from "@/components/SeoPageLiveExtras";
import RemembranceDayTribute from "@/components/RemembranceDayTribute";
import { AccountMenu, MobileAccountMenu } from "@/components/passenger-auth/AccountMenu";

const Navbar = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    // Use passive listener for better scroll performance
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <>
    <nav className={`fixed top-[32px] left-0 right-0 z-50 transition-all duration-700 ease-out ${
      scrolled 
        ? 'bg-black/70 backdrop-blur-2xl shadow-[0_8px_32px_rgba(0,0,0,0.4)] border-b border-white/5' 
        : 'bg-black/60 backdrop-blur-xl'
    }`}>
      <div className="max-w-[1600px] mx-auto px-4 md:px-8">
        <div className="flex items-center justify-between h-[76px] md:h-[88px]">
          <div className="flex min-w-0 flex-1 items-center gap-4 lg:gap-2 xl:gap-4 min-[1440px]:gap-6">
            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              <RemembranceDayTribute />
              <Link href="/" className="flex items-center shrink-0">
                <Image 
                  src="/logo1.png" 
                  alt="SARJ Worldwide Chauffeur Services Logo" 
                  width={210}
                  height={110}
                  className="object-contain object-left w-auto h-[52px] sm:h-[60px] md:h-[100px] md:w-[190px] lg:max-[1535px]:w-[140px]"
                />
              </Link>
            </div>

            {/* Same menu as always; only the spacing closes up on smaller screens so nothing overlaps. */}
            <div className="hidden lg:flex flex-1 items-center justify-center gap-1 max-[1535px]:[&>a]:!px-3 max-[1535px]:[&>div>button]:!px-3 max-[1535px]:[&>a]:!text-[14px] max-[1535px]:[&>div>button]:!text-[14px] max-[1439px]:gap-0 max-[1439px]:[&>a]:!px-2.5 max-[1439px]:[&>div>button]:!px-2.5 max-[1439px]:[&>a]:!text-[13px] max-[1439px]:[&>div>button]:!text-[13px] max-xl:[&>a]:!px-1.5 max-xl:[&>div>button]:!px-1.5 max-xl:[&>a]:!text-[11px] max-xl:[&>div>button]:!text-[11px]">
              <Link href="/" className="text-white/90 px-3 xl:px-4 py-2.5 text-[14px] xl:text-[15px] font-normal hover:text-[#C9A063] hover:bg-white/5 hover:backdrop-blur-sm rounded-xl transition-all duration-300 whitespace-nowrap">
                HOME
              </Link>
              
              <Link href="/about" className="text-white/90 px-3 xl:px-4 py-2.5 text-[14px] xl:text-[15px] font-normal hover:text-[#C9A063] hover:bg-white/5 hover:backdrop-blur-sm rounded-xl transition-all duration-300 whitespace-nowrap">
                ABOUT
              </Link>
              
              <Link href="/fleet" className="text-white/90 px-3 xl:px-4 py-2.5 text-[14px] xl:text-[15px] font-normal hover:text-[#C9A063] hover:bg-white/5 hover:backdrop-blur-sm rounded-xl transition-all duration-300 whitespace-nowrap">
                FLEET
              </Link>
              
              <ServicesNavDropdown variant="desktop" />
              <AirportsNavDropdown variant="desktop" />
              
              <Link href="/quote" className="text-white/90 px-3 xl:px-4 py-2.5 text-[14px] xl:text-[15px] font-normal hover:text-[#C9A063] hover:bg-white/5 hover:backdrop-blur-sm rounded-xl transition-all duration-300 whitespace-nowrap">
                ONLINE QUOTE
              </Link>
              
              <Link href="/contact" className="text-white/90 px-3 xl:px-4 py-2.5 text-[14px] xl:text-[15px] font-normal hover:text-[#C9A063] hover:bg-white/5 hover:backdrop-blur-sm rounded-xl transition-all duration-300 whitespace-nowrap">
                CONTACT
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0 pl-4 lg:max-xl:gap-2 lg:max-xl:pl-2">
            <AccountMenu />

            <Link
              href="/reservation"
              className="group relative hidden lg:inline-flex items-center justify-center gap-2 px-3 xl:px-6 py-2.5 rounded-md border border-[#C9A063]/70 bg-white/[0.06] backdrop-blur-md text-[#F0E6D3] text-[11px] xl:text-[12px] font-semibold uppercase tracking-[0.14em] hover:bg-[#C9A063] hover:text-white hover:border-[#C9A063] hover:shadow-[0_0_24px_rgba(201,160,99,0.35)] transition-all duration-300 whitespace-nowrap"
            >
              Online Reservation
              <ChevronRight className="w-3.5 h-3.5 opacity-80 group-hover:translate-x-0.5 transition-transform duration-300" strokeWidth={2} />
            </Link>

            <button
              type="button"
              className="lg:hidden text-white"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              aria-label={isMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={isMenuOpen}
            >
              {isMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {isMenuOpen && (
        <div className="lg:hidden bg-black border-t border-gray-800 max-h-[calc(100vh-110px)] overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y">
          <div className="px-4 pt-2 pb-[calc(4rem+env(safe-area-inset-bottom,0px))] space-y-2 min-h-0">
            <Link href="/" onClick={() => setIsMenuOpen(false)} className="block w-full text-white px-4 py-2.5 text-base font-medium text-left">
              HOME
            </Link>
            
            <Link href="/about" onClick={() => setIsMenuOpen(false)} className="block w-full text-white px-4 py-2.5 text-base font-medium text-left">
              ABOUT
            </Link>
            
            <Link href="/fleet" onClick={() => setIsMenuOpen(false)} className="block w-full text-white px-4 py-2.5 text-base font-medium text-left">
              FLEET
            </Link>
            
            <ServicesNavDropdown variant="mobile" onNavigate={() => setIsMenuOpen(false)} />
            <AirportsNavDropdown variant="mobile" onNavigate={() => setIsMenuOpen(false)} />
            
            <Link href="/quote" onClick={() => setIsMenuOpen(false)} className="block w-full text-white px-4 py-2.5 text-base font-medium text-left">
              ONLINE QUOTE
            </Link>
            
            <Link href="/contact" onClick={() => setIsMenuOpen(false)} className="block w-full text-white px-4 py-2.5 text-base font-medium text-left">
              CONTACT
            </Link>
            
            <Link
              href="/reservation"
              onClick={() => setIsMenuOpen(false)}
              className="flex w-full mt-2 items-center justify-center gap-2 px-4 py-3 rounded-md border border-[#C9A063]/70 bg-white/[0.06] text-[#F0E6D3] text-sm font-semibold uppercase tracking-[0.14em] hover:bg-[#C9A063] hover:text-white transition-all"
            >
              Online Reservation
            </Link>

            <MobileAccountMenu onNavigate={() => setIsMenuOpen(false)} />

            <div className="pt-3 mt-3 pb-2 border-t border-gray-800">
              <div className="flex items-center gap-2 text-white px-4">
                <Phone className="w-4 h-4" />
                <span className="text-sm">+1 (416) 893-5779</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </nav>
    <SeoBodySlot position="top" />
    </>
  );
};

export default Navbar;
