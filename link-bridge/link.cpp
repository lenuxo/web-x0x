#include <ableton/Link.hpp>

#include <cmath>
#include <iomanip>
#include <iostream>
#include <locale>
#include <sstream>
#include <string>

int main()
{
    constexpr double quantum = 4;
    ableton::Link link{120.0};
    std::cout.imbue(std::locale::classic());
    std::cout << std::setprecision(17);

    std::string line;
    while (std::getline(std::cin, line)) {
        std::istringstream input{line};
        std::string command;
        input >> command;
        if (command == "enable") {
            int enabled{};
            if (input >> enabled) link.enable(enabled != 0);
        } else if (command == "sample") {
            unsigned long request{};
            if (!(input >> request)) continue;
            const auto state = link.captureAppSessionState();
            const auto now = link.clock().micros();
            std::cout << "{\"id\":" << request
                      << ",\"time\":" << now.count() / 1000.0
                      << ",\"beat\":" << state.beatAtTime(now, quantum)
                      << ",\"tempo\":" << state.tempo()
                      << ",\"peers\":" << link.numPeers() << '}' << std::endl;
        } else if (command == "tempo") {
            double bpm{};
            if (!(input >> bpm) || !std::isfinite(bpm) || bpm < 20 || bpm > 999) continue;
            auto state = link.captureAppSessionState();
            state.setTempo(bpm, link.clock().micros());
            link.commitAppSessionState(state);
        }
    }
}
