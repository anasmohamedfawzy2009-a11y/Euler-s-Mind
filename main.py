"""SAT Math Tutor desktop entry point for Raspberry Pi OS."""
from pathlib import Path
import threading
from urllib.parse import urlsplit

import gi
gi.require_version("Gtk", "3.0")
gi.require_version("WebKit2", "4.1")
from gi.repository import Gio, GLib, Gtk, WebKit2
from server import make_server


class Tutor(Gtk.Application):
    def __init__(self):
        super().__init__(application_id="org.satworkbook.MathTutor", flags=Gio.ApplicationFlags.FLAGS_NONE)
        self.window = self.server = None

    def do_activate(self):
        if self.window:
            self.window.present()
            return
        data = Path(GLib.get_user_data_dir()) / "sat-math-tutor"
        cache = Path(GLib.get_user_cache_dir()) / "sat-math-tutor"
        try:
            self.server = make_server(cache / "questions", data=data)
        except OSError as error:
            dialog = Gtk.MessageDialog(message_type=Gtk.MessageType.ERROR,
                                       buttons=Gtk.ButtonsType.CLOSE, text="Could not open SAT Math Tutor")
            dialog.format_secondary_text(f"Check disk access and that local port 42871 is available.\n{error}")
            dialog.run()
            dialog.destroy()
            return
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.origin = f"http://127.0.0.1:{self.server.server_port}"
        manager = WebKit2.WebsiteDataManager(base_data_directory=str(data), base_cache_directory=str(cache / "window"))
        context = WebKit2.WebContext.new_with_website_data_manager(manager)
        view = WebKit2.WebView.new_with_context(context)
        view.get_settings().set_enable_html5_local_storage(True)
        view.connect("decide-policy", self.navigation)
        self.window = Gtk.ApplicationWindow(application=self, title="SAT Math Tutor")
        self.window.set_default_size(860, 620)
        self.window.add(view)
        self.window.show_all()
        view.load_uri(self.origin + "/")

    def navigation(self, view, decision, kind):
        if kind in (WebKit2.PolicyDecisionType.NAVIGATION_ACTION, WebKit2.PolicyDecisionType.NEW_WINDOW_ACTION):
            action = decision.get_navigation_action()
            uri = action.get_request().get_uri()
            if uri.startswith(self.origin + "/"):
                return False
            decision.ignore()
            if action.is_user_gesture() and urlsplit(uri).scheme == "https":
                Gio.AppInfo.launch_default_for_uri(uri, None)
            return True
        return False

    def do_shutdown(self):
        if self.server:
            self.server.journal.close()
            self.server.shutdown()
            self.server.server_close()
            reader = self.server.services.reader
            if reader is not None and hasattr(reader, "close"):
                reader.close()
        Gtk.Application.do_shutdown(self)


if __name__ == "__main__":
    raise SystemExit(Tutor().run(None))
