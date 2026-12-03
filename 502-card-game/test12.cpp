#include <windows.h>   
#include <iostream>    
#include <iomanip>     
#include <fstream>     
#include <string>      
#include <cstdlib>     
#include <ctime>       
using namespace std;

const int PLAYERS = 2;
const int MAX_SCORES = 10;
const int SUITS = 4;
const int CARDS_PER_ROW = 10;
const int LONGEST_NAME = 12;
const char SCORE_FILE[] = "highscores.txt";
const int HEARTS = 1, DIAMONDS = 2;
const int TWO = 1;
const int ACE_OF_SPADES = 0, SEVEN_OF_HEARTS = 19;
const int NO_DEMAND = -1;
const int BLACK = 0, WHITE = 7, GREY = 8, LIGHT_GREEN = 10, LIGHT_RED = 12;
const int BLUE = 9, CYAN = 11, MAGENTA = 13, YELLOW = 14, BRIGHT_WHITE = 15;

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
        setColor(LIGHT_RED, BLACK);
        cout << "Please enter a number from " << low << " to " << high << ": ";
        setColor(WHITE, BLACK);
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
    printCardName(ACE_OF_SPADES, WHITE);
    cout << " : next player draws 5 (answer with any Ace).\n";
    printMenuNumber(6);
    cout << "8 : next player is skipped (answer with an 8).\n";
    printMenuNumber(7);
    printCardName(SEVEN_OF_HEARTS, WHITE);
    cout << " : play it and you win the round at once!\n";
    printMenuNumber(8);
    cout << "Cards left in the loser's hand are added to their total:\n     ";
    printCardName(SEVEN_OF_HEARTS, WHITE);
    cout << "and";
    printCardName(ACE_OF_SPADES, WHITE);
    cout << " = 100,  2 / 8 / J = 30,  other Aces = 20,\n";
    cout << "     10 / Q / K = 10,  every other card = 5.\n";
    printMenuNumber(9);
    cout << "Reach 502 points and you lose the game.\n";
    cout << "------------------------------------------------------------\n";
    cout << "(Press Enter to return to the Main Menu...)";
    waitForEnter();
}

void setupPlayers(string names[], int colors[], bool isComputer[], bool vsComputer) {
    const string COLOR_NAMES[4] = {"Blue", "Cyan", "Magenta", "Yellow"};
    const int COLOR_CODES[4] = {BLUE, CYAN, MAGENTA, YELLOW};

    for (int p = 0; p < PLAYERS; p++) {
        names[p] = "";
        colors[p] = BLACK;
        isComputer[p] = false;
    }

    int humans = 2;
    if (vsComputer)
        humans = 1;

    for (int p = 0; p < humans; p++) {
        cout << "\nEnter name for Player " << p + 1 << " (one word): ";
        string name = readOneWord();
        while (name == "" || (int)name.length() > LONGEST_NAME || name == names[0] || name == "Computer") {
            setColor(LIGHT_RED, BLACK);
            cout << "Enter one word, at most " << LONGEST_NAME << " letters, not already used: ";
            setColor(WHITE, BLACK);
            name = readOneWord();
        }
        names[p] = name;

        cout << "Choose a colour for " << name << ":\n";
        for (int c = 0; c < 4; c++) {
            if (COLOR_CODES[c] == colors[0])
                setColor(GREY, BLACK);
            else
                setColor(COLOR_CODES[c], BLACK);
            cout << c + 1 << ". " << COLOR_NAMES[c] << "   ";
        }
        setColor(WHITE, BLACK);
        cout << "\nEnter your choice (1-4): ";

        int choice = readChoice(1, 4);
        while (COLOR_CODES[choice - 1] == colors[0]) {
            setColor(LIGHT_RED, BLACK);
            cout << "That colour is already taken. Choose another (1-4): ";
            setColor(WHITE, BLACK);
            choice = readChoice(1, 4);
        }
        colors[p] = COLOR_CODES[choice - 1];
    }

    if (vsComputer) {
        names[1] = "Computer";
        isComputer[1] = true;
        colors[1] = YELLOW;
        if (colors[0] == YELLOW)
            colors[1] = BLUE;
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
    for (int p = 0; p < PLAYERS; p++) {
        if (p == currentPlayer)
            cout << "   >> ";
        else
            cout << "      ";
        setColor(colors[p], BLACK);
        cout << left << setw(16) << names[p];
        setColor(WHITE, BLACK);
        cout << setw(10) << totals[p] << handSize[p] << "\n";
    }
    cout << "--------------------------------------------------\n";
}

void showTopCard(int topCard, int deckSize, int pendingDraw, bool pendingSkip, int demandSuit) {
    cout << "Cards in draw pile: " << deckSize << "\n";
    setColor(BRIGHT_WHITE, BLACK);
    cout << "Top card:  +-----+\n";
    cout << "           | ";
    printCardName(topCard, BRIGHT_WHITE);
    printPadding(topCard);
    cout << "\n           +-----+\n";

    setColor(YELLOW, BLACK);
    if (pendingSkip) {
        cout << "  SKIP: Play an 8, or press 0 to accept the skip.\n";
    } else if (pendingDraw > 0) {
        cout << "  PENALTY: Play ";
        if (getValue(topCard) == TWO)
            cout << "a 2";
        else
            cout << "an Ace";
        cout << ", or press 0 to draw " << pendingDraw << " cards.\n";
    } else if (demandSuit != NO_DEMAND) {
        cout << "  JACK DEMAND: Play a card of ";
        printSuitName(demandSuit, YELLOW);
        cout << ", a Jack or ";
        printCardName(SEVEN_OF_HEARTS, YELLOW);
        cout << ", or press 0 to draw.\n";
    }
    setColor(WHITE, BLACK);
}

void printHand(int hand[], int handSize, bool legal[]) {
    for (int start = 0; start < handSize; start = start + CARDS_PER_ROW) {
        int end = start + CARDS_PER_ROW;
        if (end > handSize)
            end = handSize;

        for (int line = 1; line <= 3; line++) {
            for (int i = start; i < end; i++) {
                int color = GREY;
                if (legal[i])
                    color = LIGHT_GREEN;
                setColor(color, BLACK);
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

        setColor(WHITE, BLACK);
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
    string names[MAX_SCORES];
    int scores[MAX_SCORES];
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
    string names[MAX_SCORES];
    int scores[MAX_SCORES];
    int count = 0;
    loadScores(names, scores, count);

    int position = insertScore(names, scores, count, winnerName, winnerScore);
    if (position == -1) {
        cout << winnerName << "'s score is not in the top " << MAX_SCORES << ".\n";
        return;
    }

    ofstream file(SCORE_FILE);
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
    for (int suit = 0; suit < SUITS; suit++) {
        printMenuNumber(suit + 1);
        printSuitName(suit, WHITE);
        cout << "   ";
    }
    cout << "\nEnter your choice (1-4): ";
    return readChoice(1, 4) - 1;
}

void printMenuNumber(int number) {
    setColor(LIGHT_RED, BLACK);
    cout << number << ". ";
    setColor(WHITE, BLACK);
}

void printName(string name, int color) {
    setColor(color, BLACK);
    cout << name;
    setColor(WHITE, BLACK);
}

void printCardName(int card, int textColor) {
    printValue(card);
    if (getSuit(card) == HEARTS || getSuit(card) == DIAMONDS)
        setColor(LIGHT_RED, BLACK);
    printSuit(card);
    setColor(textColor, BLACK);
}

void printSuitName(int suit, int textColor) {
    const string SUIT_NAMES[4] = {"SPADES ", "HEARTS ", "DIAMONDS ", "CLUBS "};
    cout << SUIT_NAMES[suit];
    if (suit == HEARTS || suit == DIAMONDS)
        setColor(LIGHT_RED, BLACK);
    printSuit(suit * 13);
    setColor(textColor, BLACK);
}

void printPenaltyNotice(string name, int color, int pendingDraw, int topCard) {
    printName(name, color);
    cout << " must draw " << pendingDraw << " cards or play ";
    if (getValue(topCard) == TWO)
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
    if (position >= MAX_SCORES)
        return -1;

    if (count < MAX_SCORES)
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
    ifstream file(SCORE_FILE);
    string name;
    int score;
    while (file >> name >> score)
        insertScore(names, scores, count, name, score);
    file.close();
}




