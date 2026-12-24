"""
Smart ATM 3D End-to-End Selenium Test Suite (Python)

Runs slowly in a visible Chrome window by default so you can watch every step:
    python "d:\\SMART ATM\\tests\\test_smart_atm_selenium.py"

Options:
    --delay 1.0     Seconds to pause between UI actions (default: 0.9)
    --headless      Run Chrome headlessly without opening a window
    --url URL       Connect to an already-running Smart ATM URL (e.g. http://localhost:5173)
"""

import argparse
import glob
import os
import subprocess
import sys
import time
import traceback
import urllib.request

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BACKEND_EXE = os.path.join(ROOT_DIR, "backend", "atm_server.exe")


def find_cached_chromedriver():
    pattern = os.path.join(
        os.path.expanduser("~"),
        ".cache",
        "selenium",
        "chromedriver",
        "win64",
        "*",
        "chromedriver.exe",
    )
    matches = sorted(glob.glob(pattern))
    return matches[-1] if matches else None


def wait_http_ok(url: str, timeout: float = 20.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1.5) as resp:
                if 200 <= resp.status < 400:
                    return True
        except Exception:
            time.sleep(0.3)
    return False


class SmartATMSeleniumRunner:
    def __init__(self, base_url: str, delay: float, headless: bool):
        self.base_url = base_url.rstrip("/")
        self.delay = delay
        self.headless = headless
        self.driver = None
        self.wait = None
        self.results = []

    def pause(self, multiplier: float = 1.0):
        if self.delay > 0:
            time.sleep(self.delay * multiplier)

    def setup(self):
        options = Options()
        options.add_argument("--no-first-run")
        options.add_argument("--no-default-browser-check")
        if self.headless:
            options.add_argument("--headless=new")
            options.add_argument("--window-size=1440,920")
            options.add_argument("--enable-webgl")
            options.add_argument("--use-gl=angle")
            options.add_argument("--use-angle=swiftshader")
            options.add_argument("--no-sandbox")
            options.add_argument("--disable-dev-shm-usage")
        else:
            # In visible mode, let Chrome use native GPU hardware acceleration
            # (forcing SwiftShader in visible mode causes a blank white window on Windows)
            options.add_argument("--start-maximized")

        driver_path = find_cached_chromedriver()
        if driver_path:
            self.driver = webdriver.Chrome(service=Service(executable_path=driver_path), options=options)
        else:
            self.driver = webdriver.Chrome(options=options)
        if not self.headless:
            try:
                self.driver.maximize_window()
            except Exception:
                pass
        self.wait = WebDriverWait(self.driver, 15)

    def teardown(self):
        if self.driver:
            self.driver.quit()

    def click(self, by, value):
        el = self.wait.until(EC.element_to_be_clickable((by, value)))
        self.driver.execute_script("arguments[0].scrollIntoView({block: 'center', behavior: 'instant'});", el)
        self.pause(0.35)
        el.click()
        self.pause(0.85)
        return el

    def click_xpath(self, xpath: str):
        return self.click(By.XPATH, xpath)

    def send_keys_global(self, *keys):
        actions = ActionChains(self.driver)
        for k in keys:
            actions.send_keys(k)
        actions.perform()
        self.pause(0.55)

    def run_test(self, name: str, fn):
        print(f"\n[RUN ] {name}", flush=True)
        try:
            fn()
            print(f"[PASS] {name}", flush=True)
            self.results.append((name, True, ""))
        except Exception as exc:
            tb = traceback.format_exc()
            print(f"[FAIL] {name}: {exc}\n{tb}", flush=True)
            self.results.append((name, False, f"{type(exc).__name__}: {exc}"))

    # -------------------- TEST CASES --------------------

    def test_01_initial_load_and_cartridge_flip(self):
        # Reset backend state cleanly in case we attached to an already-used server
        try:
            req = urllib.request.Request(f"{self.base_url}/api/reset", data=b"{}", method="POST")
            urllib.request.urlopen(req, timeout=3).read()
        except Exception:
            pass

        print(f"       Navigating to {self.base_url} ...", flush=True)
        self.driver.get(self.base_url)
        # Allow extra time on first load for Vite to bundle Three.js + React 3D scene
        WebDriverWait(self.driver, 45).until(
            lambda d: "Online" in d.find_element(By.CSS_SELECTOR, ".status-pill").text
        )
        assert "Smart ATM" in self.driver.find_element(By.CSS_SELECTOR, ".brand-title").text

        # Verify default Vault & Balance HUD
        hud_text = self.driver.find_element(By.CSS_SELECTOR, ".viewport-hud-top").text
        assert "1,05,000" in hud_text, f"Expected vault ₹1,05,000 in HUD, got: {hud_text}"
        assert "1,00,000" in hud_text, f"Expected balance ₹1,00,000 in HUD, got: {hud_text}"

        # Flip ₹500 cartridge note photo Front -> Back -> Front
        note_img = self.wait.until(EC.element_to_be_clickable((By.CSS_SELECTOR, 'img[alt*="500"]')))
        assert "500-front.png" in note_img.get_attribute("src")
        note_img.click()
        self.pause(0.6)
        assert "500-back.png" in self.driver.find_element(By.CSS_SELECTOR, 'img[alt*="500"]').get_attribute("src")
        self.driver.find_element(By.CSS_SELECTOR, 'img[alt*="500"]').click()
        self.pause(0.5)

    def test_02_camera_xray_and_audio_controls(self):
        # Toggle X-Ray Vault ON -> switches camera to Cartridges
        self.click_xpath("//button[contains(., 'X-Ray Vault')]")
        assert "X-Ray Vault: ON" in self.driver.page_source

        # Cycle camera presets
        self.click_xpath("//div[contains(@class,'camera-bar')]//button[contains(., 'Dispenser')]")
        self.click_xpath("//div[contains(@class,'camera-bar')]//button[contains(., 'Studio')]")
        self.click_xpath("//div[contains(@class,'camera-bar')]//button[contains(., 'Front')]")

        # Toggle Sound button off & back on
        self.click(By.CSS_SELECTOR, 'button[title="Toggle ATM Audio Effects"]')
        self.click(By.CSS_SELECTOR, 'button[title="Toggle ATM Audio Effects"]')

    def test_03_card_insert_wrong_pin_and_valid_pin(self):
        # Click body/viewport safely then press Enter to insert EMV card
        self.driver.find_element(By.TAG_NAME, "body").click()
        self.send_keys_global(Keys.ENTER)

        # Wait through Reading EMV Chip (750ms) -> PIN_ENTRY stage
        self.wait.until(lambda d: "Enter PIN (1234)" in d.find_element(By.CSS_SELECTOR, ".panel-pane").text)
        self.pause(0.5)

        # Enter wrong PIN 9999 + Enter
        for ch in "9999":
            self.send_keys_global(ch)
        self.send_keys_global(Keys.ENTER)
        self.pause(0.8)

        # Enter correct PIN 1234 + Enter -> MAIN_MENU
        for ch in "1234":
            self.send_keys_global(ch)
        self.send_keys_global(Keys.ENTER)
        self.wait.until(lambda d: "Side Buttons" in d.find_element(By.CSS_SELECTOR, ".panel-pane").text)

    def test_04_dp_inspector_worked_example(self):
        self.click_xpath("//nav[contains(@class,'nav-tabs')]//button[contains(., 'DP Inspector')]")
        self.click_xpath("//button[contains(., 'Run Sample Withdrawal')]")

        # Clicking Run Sample Withdrawal switches to 3D ATM and dispenses ₹1,250
        self.wait.until(lambda d: "Dispensed: ₹1,250" in d.find_element(By.CSS_SELECTOR, ".panel-pane").text)

        # Now open DP Inspector to inspect GCD scaling, Binary Split & Backtracking
        self.click_xpath("//nav[contains(@class,'nav-tabs')]//button[contains(., 'DP Inspector')]")
        self.wait.until(lambda d: "OPTIMAL_DISPENSE" in d.find_element(By.CSS_SELECTOR, ".panel-pane").text)
        panel_text = self.driver.find_element(By.CSS_SELECTOR, ".panel-pane").text
        assert "₹50" in panel_text
        assert "4 notes min" in panel_text

        self.click_xpath("//nav[contains(@class,'nav-tabs')]//button[contains(., '3D ATM')]")

    def test_05_greedy_vs_dp_lab_all_scenarios(self):
        self.click_xpath("//nav[contains(@class,'nav-tabs')]//button[contains(., 'Greedy vs DP')]")

        # Scenario 1: Greedy Failure Case (W=600)
        self.click_xpath("//button[contains(., 'Greedy Failure Case')]")
        self.wait.until(lambda d: "Stuck Remainder: ₹100" in d.find_element(By.CSS_SELECTOR, ".panel-pane").text)
        assert "OPTIMAL" in self.driver.find_element(By.CSS_SELECTOR, ".panel-pane").text

        # Scenario 2: Greedy Suboptimal Note Count (W=800)
        self.click_xpath("//button[contains(., 'Greedy Suboptimal Note Count')]")
        self.wait.until(lambda d: "SUBOPTIMAL" in d.find_element(By.CSS_SELECTOR, ".panel-pane").text)
        text = self.driver.find_element(By.CSS_SELECTOR, ".panel-pane").text
        assert "Total: 4 notes" in text
        assert "OPTIMAL" in text

        # Scenario 3: Standard Optimal Case (₹1,250)
        self.click_xpath("//button[contains(., 'Standard Optimal Case')]")
        self.wait.until(lambda d: "Total: 4 notes" in d.find_element(By.CSS_SELECTOR, ".panel-pane").text)

        # Load Suboptimal Greedy Case (W=800) onto live 3D ATM
        self.click_xpath("//button[contains(., 'Greedy Suboptimal Note Count')]")
        self.pause(0.4)
        self.click_xpath("//button[contains(., 'Load to 3D ATM')]")
        self.wait.until(lambda d: "Type any amount" in d.find_element(By.CSS_SELECTOR, ".panel-pane").text)

    def test_06_live_3d_withdrawal_and_receipt_modal(self):
        # Amount 800 is preloaded from Scenario 2 -> press Enter to dispense 2x ₹400 notes
        self.send_keys_global(Keys.ENTER)
        self.wait.until(lambda d: "Dispensed: ₹800" in d.find_element(By.CSS_SELECTOR, ".panel-pane").text)
        assert "2 notes" in self.driver.find_element(By.CSS_SELECTOR, ".panel-pane").text

        # Open Thermal Receipt Modal and close it
        self.click_xpath("//button[contains(., 'Receipt')]")
        self.wait.until(lambda d: "CASH WITHDRAWAL" in d.find_element(By.TAG_NAME, "body").text)
        self.pause(0.8)
        self.click_xpath("//button[contains(., 'Close')]")

    def test_07_invalid_amount_declined_error_handling(self):
        # Load an invalid amount (₹123, not divisible by GCD=50) onto 3D ATM via Greedy Lab
        self.click_xpath("//nav[contains(@class,'nav-tabs')]//button[contains(., 'Greedy vs DP')]")
        amt_input = self.wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, '.panel-pane input[type="number"]')))
        amt_input.clear()
        amt_input.send_keys("123")
        self.pause(0.4)
        self.click_xpath("//button[contains(., 'Load to 3D ATM')]")
        self.wait.until(lambda d: "Type any amount" in d.find_element(By.CSS_SELECTOR, ".panel-pane").text)

        self.send_keys_global(Keys.ENTER)
        self.wait.until(lambda d: "Transaction Declined" in d.find_element(By.CSS_SELECTOR, ".panel-pane").text)
        self.send_keys_global(Keys.ENTER)

    def test_08_vault_manager_empty_refill_and_reset(self):
        self.click_xpath("//nav[contains(@class,'nav-tabs')]//button[contains(., 'Vault Stock')]")
        self.wait.until(lambda d: "Cartridge Vault Manager" in d.find_element(By.CSS_SELECTOR, ".panel-pane").text)

        # Empty first cassette -> Apply Stock
        self.click_xpath("(//button[contains(., 'Empty')])[1]")
        self.click_xpath("//button[contains(., 'Apply Stock')]")
        self.pause(0.6)

        # Refill Max -> Reset System -> verify restored to default ₹1,05,000
        self.click_xpath("//button[contains(., 'Refill Max')]")
        self.click_xpath("//button[contains(., 'Reset')]")
        self.wait.until(lambda d: "1,05,000" in d.find_element(By.CSS_SELECTOR, ".viewport-hud-top").text)

    def run_all(self):
        self.setup()
        try:
            tests = [
                ("01. Initial Load, HUD & Currency Flip", self.test_01_initial_load_and_cartridge_flip),
                ("02. Camera Presets, X-Ray Vault & Audio", self.test_02_camera_xray_and_audio_controls),
                ("03. Card Insert, Wrong PIN & Valid PIN 1234", self.test_03_card_insert_wrong_pin_and_valid_pin),
                ("04. DP Inspector Worked Example (₹1,250)", self.test_04_dp_inspector_worked_example),
                ("05. Greedy vs DP Lab (All 3 Scenarios)", self.test_05_greedy_vs_dp_lab_all_scenarios),
                ("06. Live 3D Withdrawal (₹800) & Receipt Modal", self.test_06_live_3d_withdrawal_and_receipt_modal),
                ("07. Invalid Amount Declined Handling", self.test_07_invalid_amount_declined_error_handling),
                ("08. Vault Empty, Refill Max & System Reset", self.test_08_vault_manager_empty_refill_and_reset),
            ]
            for label, fn in tests:
                self.run_test(label, fn)
        finally:
            self.teardown()

        passed = sum(1 for _, ok, _ in self.results if ok)
        total = len(self.results)
        print("\n" + "=" * 60)
        print(f"Smart ATM Selenium Summary: {passed}/{total} tests passed")
        print("=" * 60)
        for name, ok, err in self.results:
            print(f" - {name}: {'PASS' if ok else f'FAIL ({err})'}")
        return passed == total


def run_cpp_unit_tests():
    print("[STEP] Running C++14 Engine Unit Tests (atm_server.exe --test)...", flush=True)
    res = subprocess.run([BACKEND_EXE, "--test"], cwd=ROOT_DIR, capture_output=True, text=True)
    print(res.stdout.strip(), flush=True)
    if res.returncode != 0:
        print(res.stderr, flush=True)
        raise RuntimeError(f"C++ unit tests failed with code {res.returncode}")


def main():
    parser = argparse.ArgumentParser(description="Smart ATM Python Selenium E2E Suite")
    parser.add_argument("--delay", type=float, default=0.9, help="Delay between actions in seconds (default: 0.9)")
    parser.add_argument("--headless", action="store_true", help="Run Chrome headlessly")
    parser.add_argument("--url", default="", help="Use an already-running Smart ATM URL")
    args = parser.parse_args()

    run_cpp_unit_tests()

    cpp_proc = None
    vite_proc = None
    target_url = args.url.strip()

    try:
        if not target_url:
            if wait_http_ok("http://127.0.0.1:8080/api/state", timeout=0.6):
                print("[STEP] C++14 Backend already running on http://127.0.0.1:8080", flush=True)
            else:
                print("[STEP] Starting C++14 Backend on http://127.0.0.1:8080...", flush=True)
                cpp_proc = subprocess.Popen(
                    [BACKEND_EXE, "--port", "8080"],
                    cwd=ROOT_DIR,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                if not wait_http_ok("http://127.0.0.1:8080/api/state", timeout=10):
                    raise RuntimeError("Smart ATM C++ backend failed to start on port 8080.")

            if wait_http_ok("http://localhost:5173", timeout=0.6):
                print("[STEP] Vite Frontend already running on http://localhost:5173", flush=True)
                target_url = "http://localhost:5173"
            else:
                print("[STEP] Starting Vite 3D Frontend on http://localhost:5173...", flush=True)
                vite_bin = os.path.join(ROOT_DIR, "node_modules", "vite", "bin", "vite.js")
                vite_proc = subprocess.Popen(
                    ["node", vite_bin, "--port", "5173", "--strictPort"],
                    cwd=ROOT_DIR,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                target_url = "http://localhost:5173"
                if not wait_http_ok(target_url, timeout=20):
                    raise RuntimeError("Smart ATM Vite frontend failed to start on port 5173.")
            print("[STEP] Both servers online. Launching Chrome...", flush=True)

        runner = SmartATMSeleniumRunner(base_url=target_url, delay=args.delay, headless=args.headless)
        ok = runner.run_all()
        sys.exit(0 if ok else 1)
    finally:
        for proc in (vite_proc, cpp_proc):
            if proc:
                try:
                    if os.name == "nt":
                        subprocess.run(
                            ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                            capture_output=True,
                        )
                    else:
                        proc.terminate()
                        proc.wait(timeout=4)
                except Exception:
                    try:
                        proc.kill()
                    except Exception:
                        pass


if __name__ == "__main__":
    main()
