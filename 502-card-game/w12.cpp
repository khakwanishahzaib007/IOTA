#include <windows.h>
#include <iostream>
#include <iomanip>
#include <fstream>
#include <string>
#include <cstdlib>
#include <ctime>
using namespace std;

const int Players = 2;
const int max_scores = 10;
const int Suits = 4;
const int Cardsper_row = 10;
const int Longest_name = 12;
const char Score_file[] = "highscores.txt";
const int Hearts = 1, Diamound = 2;
const int Two = 1;
const int Ace_of_spades = 0, seven_of_hearts = 19;
const int No_Demand = -1;
const int Black = 0, White = 7, grey = 8, Light_Green = 10, Light_red = 12;
const int Blue = 9, Cyan = 11, Magenta = 13, yellow = 14, Bright_white = 15;

string readLine();
void waitForEnter();
string readOneWord();
void printMenuNumber(int number);
void printName(string name, int color);
void printCardName(int card, int textColor);
void printSuitName(int suit, int textColor);
int insertScore(string names[], int scores[], int &count, string name, int score);
void loadScores(string names[], int scores[], int &count);

void setColor(int textColor, int bgColor) {
    HANDLE console = GetStdHandle(STD_OUTPUT_HANDLE);
    SetConsoleTextAttribute(console, (bgColor << 4) | textColor);
}

int getSuit(int card) {
    return card / 13;
}

int getValue(int card) {
    return card % 13;
}

void printValue(int card) {
    int value = getValue(card);
    if (value == 0)
        cout << "A";
    else if (value == 10)
        cout << "J";
    else if (value == 11)
        cout << "Q";
    else if (value == 12)
        cout << "K";
    else
        cout << value + 1;
}

void printSuit(int card) {
    int suit = getSuit(card);
    if (suit == 0)
        cout << char(6);
    else if (suit == 1)
        cout << char(3);
    else if (suit == 2)
        cout << char(4);
    else
        cout << char(5);
}

void printPadding(int card) {
    if (getValue(card) == 9)
        cout << " |";
    else
        cout << "  |";
}

void clearScreen() {
    system("CLS");
}

int readChoice(int low, int high) {
    while (true) {
        string line = readLine();
        bool valid = line.length() >= 1 && line.length() <= 3;
        int number = 0;
        for (int i = 0; i < (int)line.length(); i++) {
            if (line[i] < '0' || line[i] > '9')
                valid = false;
            else
                number = number * 10 + (line[i] - '0');
        }
        if (valid && number >= low && number <= high)
            return number;
        setColor(Light_red, Black);
        cout << "Please enter a number from " << low << " to " << high << ": ";
        setColor(White, Black);
    }
}

void showInstructions() {
    cout << "------------------------------------------------------------\n";
    cout << "                        INSTRUCTIONS\n";
    cout << "------------------------------------------------------------\n";
    printMenuNumber(1);
    cout << "Each player gets 7 cards. Empty your hand to win the round.\n";
    printMenuNumber(2);
    cout << "Match the top card by suit or value, or press 0 to draw.\n";
    printMenuNumber(3);
    cout << "J : play on any card and choose the next suit.\n";
    printMenuNumber(4);
    cout << "2 : next player draws 2 (answer with a 2: 4, 6 ...).\n";
    printMenuNumber(5);
    printCardName(Ace_of_spades, White);
    cout << " : next player draws 5 (answer with any Ace).\n";
    printMenuNumber(6);
    cout << "8 : next player is skipped (answer with an 8).\n";
    printMenuNumber(7);
    printCardName(seven_of_hearts, White);
    cout << " : play it and you win the round at once!\n";
    printMenuNumber(8);
    cout << "Cards left in the loser's hand are added to their total:\n     ";
    printCardName(seven_of_hearts, White);
    cout << "and";
    printCardName(Ace_of_spades, White);
    cout << " = 100,  2 / 8 / J = 30,  other Aces = 20,\n";
    cout << "     10 / Q / K = 10,  every other card = 5.\n";
    printMenuNumber(9);
    cout << "Reach 502 points and you lose the game.\n";
    cout << "------------------------------------------------------------\n";
    cout << "(Press Enter to return to the Main Menu...)";
    waitForEnter();
}

void setupPlayers(string names[], int colors[], bool isComputer[], bool vsComputer) {
    const string color_names[4] = {"Blue", "Cyan", "Magenta", "Yellow"};
    const int color_codes[4] = {Blue, Cyan, Magenta, yellow};

    for (int p = 0; p < Players; p++) {
        names[p] = "";
        colors[p] = Black;
        isComputer[p] = false;
    }

    int humans = 2;
    if (vsComputer)
        humans = 1;

    for (int p = 0; p < humans; p++) {
        cout << "\nEnter name for Player " << p + 1 << " (one word): ";
        string name = readOneWord();
        while (name == "" || (int)name.length() > Longest_name || name == names[0] || name == "Computer") {
            setColor(Light_red, Black);
            cout << "Enter one word, at most " << Longest_name << " letters, not already used: ";
            setColor(White, Black);
            name = readOneWord();
        }
        names[p] = name;

        cout << "Choose a colour for " << name << ":\n";
        for (int c = 0; c < 4; c++) {
            if (color_codes[c] == colors[0])
                setColor(grey, Black);
            else
                setColor(color_codes[c], Black);
            cout << c + 1 << ". " << color_names[c] << "   ";
        }
        setColor(White, Black);
        cout << "\nEnter your choice (1-4): ";

        int choice = readChoice(1, 4);
        while (color_codes[choice - 1] == colors[0]) {
            setColor(Light_red, Black);
            cout << "That colour is already taken. Choose another (1-4): ";
            setColor(White, Black);
            choice = readChoice(1, 4);
        }
        colors[p] = color_codes[choice - 1];
    }

    if (vsComputer) {
        names[1] = "Computer";
        isComputer[1] = true;
        colors[1] = yellow;
        if (colors[0] == yellow)
            colors[1] = Blue;
    }

    cout << "\nPlayers ready: ";
    printName(names[0], colors[0]);
    cout << " vs ";
    printName(names[1], colors[1]);
    cout << ". Press Enter to deal...";
    waitForEnter();
}

void showScoreboard(string names[], int colors[], int totals[], int handSize[], int roundNumber, int currentPlayer) {
    cout << "--------------------------------------------------\n";
    cout << "   502 CARD GAME                        ROUND " << roundNumber << "\n";
    cout << "==================================================\n";
    cout << "        Player          Total     Cards in hand\n";
    for (int p = 0; p < Players; p++) {
        if (p == currentPlayer)
            cout << "   >> ";
        else
            cout << "      ";
        setColor(colors[p], Black);
        cout << left << setw(16) << names[p];
        setColor(White, Black);
        cout << setw(10) << totals[p] << handSize[p] << "\n";
    }
    cout << "--------------------------------------------------\n";
}

void showTopCard(int topCard, int deckSize, int pendingDraw, bool pendingSkip, int demandSuit) {
    cout << "Cards in draw pile: " << deckSize << "\n";
    setColor(Bright_white, Black);
    cout << "Top card:  +-----+\n";
    cout << "           | ";
    printCardName(topCard, Bright_white);
    printPadding(topCard);
    cout << "\n           +-----+\n";

    setColor(yellow, Black);
    if (pendingSkip) {
        cout << "  SKIP: Play an 8, or press 0 to accept the skip.\n";
    } else if (pendingDraw > 0) {
        cout << "  PENALTY: Play ";
        if (getValue(topCard) == Two)
            cout << "a 2";
        else
            cout << "an Ace";
        cout << ", or press 0 to draw " << pendingDraw << " cards.\n";
    } else if (demandSuit != No_Demand) {
        cout << "  JACK DEMAND: Play a card of ";
        printSuitName(demandSuit, yellow);
        cout << ", a Jack or ";
        printCardName(seven_of_hearts, yellow);
        cout << ", or press 0 to draw.\n";
    }
    setColor(White, Black);
}

void printHand(int hand[], int handSize, bool legal[]) {
    for (int start = 0; start < handSize; start = start + Cardsper_row) {
        int end = start + Cardsper_row;
        if (end > handSize)
            end = handSize;

        for (int line = 1; line <= 3; line++) {
            for (int i = start; i < end; i++) {
                int color = grey;
                if (legal[i])
                    color = Light_Green;
                setColor(color, Black);
                if (line == 2) {
                    cout << " | ";
                    printCardName(hand[i], color);
                    printPadding(hand[i]);
                } else {
                    cout << " +-----+";
                }
            }
            cout << "\n";
        }

        setColor(White, Black);
        for (int i = start; i < end; i++) {
            if (i + 1 < 10)
                cout << "   [" << i + 1 << "] ";
            else
                cout << "  [" << i + 1 << "] ";
        }
        cout << "\n";
    }
}

void showLeaderboard() {
    string names[max_scores];
    int scores[max_scores];
    int count = 0;
    loadScores(names, scores, count);

    cout << "==================================================\n";
    cout << "        LEADERBOARD  (lowest total is best)\n";
    cout << "==================================================\n";
    if (count == 0)
        cout << "   No scores saved yet. Win a game to get on the board!\n";
    else
        cout << "    Rank   Name              Score\n";
    for (int i = 0; i < count; i++)
        cout << "    " << left << setw(7) << i + 1 << setw(18) << names[i] << scores[i] << "\n";

    cout << "\nPress Enter to return to the main menu...";
    waitForEnter();
}

void saveWinner(string winnerName, int winnerScore) {
    string names[max_scores];
    int scores[max_scores];
    int count = 0;
    loadScores(names, scores, count);

    int position = insertScore(names, scores, count, winnerName, winnerScore);
    if (position == -1) {
        cout << winnerName << "'s score is not in the top " << max_scores << ".\n";
        return;
    }

    ofstream file(Score_file);
    for (int i = 0; i < count; i++)
        file << names[i] << " " << scores[i] << "\n";
    file.close();

    cout << winnerName << " is saved at rank " << position + 1 << " on the leaderboard!\n";
}

string readLine() {
    string line;
    if (!getline(cin, line))
        exit(0);
    return line;
}

void waitForEnter() {
    readLine();
}

string readOneWord() {
    string line = readLine();
    string word = "";
    int words = 0;
    for (int i = 0; i < (int)line.length(); i++) {
        if (line[i] != ' ') {
            if (i == 0 || line[i - 1] == ' ')
                words++;
            word = word + line[i];
        }
    }
    if (words != 1)
        return "";
    return word;
}

int readSuit() {
    cout << "Choose a suit:  ";
    for (int suit = 0; suit < Suits; suit++) {
        printMenuNumber(suit + 1);
        printSuitName(suit, White);
        cout << "   ";
    }
    cout << "\nEnter your choice (1-4): ";
    return readChoice(1, 4) - 1;
}

void printMenuNumber(int number) {
    setColor(Light_red, Black);
    cout << number << ". ";
    setColor(White, Black);
}

void printName(string name, int color) {
    setColor(color, Black);
    cout << name;
    setColor(White, Black);
}

void printCardName(int card, int textColor) {
    printValue(card);
    if (getSuit(card) == Hearts || getSuit(card) == Diamound)
        setColor(Light_red, Black);
    printSuit(card);
    setColor(textColor, Black);
}

void printSuitName(int suit, int textColor) {
    const string suit_names[4] = {"SPADES ", "HEARTS ", "DIAMONDS ", "CLUBS "};
    cout << suit_names[suit];
    if (suit == Hearts || suit == Diamound)
        setColor(Light_red, Black);
    printSuit(suit * 13);
    setColor(textColor, Black);
}

void printPenaltyNotice(string name, int color, int pendingDraw, int topCard) {
    printName(name, color);
    cout << " must draw " << pendingDraw << " cards or play ";
    if (getValue(topCard) == Two)
        cout << "a 2.\n";
    else
        cout << "an Ace.\n";
}

void showPassScreen(string name, int color) {
    cout << "\n==================================================\n";
    cout << "   Pass the computer to ";
    printName(name, color);
    cout << " and press Enter...\n";
    cout << "==================================================\n";
    waitForEnter();
}

int insertScore(string names[], int scores[], int &count, string name, int score) {
    int position = 0;
    while (position < count && scores[position] <= score)
        position++;
    if (position >= max_scores)
        return -1;

    if (count < max_scores)
        count++;
    for (int i = count - 1; i > position; i--) {
        names[i] = names[i - 1];
        scores[i] = scores[i - 1];
    }
    names[position] = name;
    scores[position] = score;
    return position;
}

void loadScores(string names[], int scores[], int &count) {
    count = 0;
    ifstream file(Score_file);
    string name;
    int score;
    while (file >> name >> score)
        insertScore(names, scores, count, name, score);
    file.close();
}
